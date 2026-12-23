/* =========================================================
   AURA Studio · Cuentas, planes y administración (local)
   ========================================================= */
window.Auth = (() => {
  const UKEY = 'aura_users_v1';
  const SKEY = 'aura_session_v1';
  const GKEY = 'aura_guest_usage_v1';
  const PEPPER = '::aura-studio';
  // La cuenta de super administrador es solo para la demo local.
  // No se guarda la contraseña en claro: solo el SHA-256 de (clave + PEPPER).
  // Al ser una app 100 % cliente esto NO es seguridad real; para producción hace falta un backend.
  const SUPER = { username: 'admin', hash: 'a3501dc0dac34405861a21decb565773691c870e41d2bc24f528083ff12eb728', name: 'Super Administrador', email: 'admin@aura.local' };
  const FREE_LIMIT = 3;
  const PREMIUM_DAYS = 365;
  const DAY = 86400000;
  const SESSION_DAYS = 7;
  const MIN_PASS = 8;

  let currentEmail = null;

  const pad = (n) => String(n).padStart(2, '0');
  const todayKey = () => {
    const d = new Date();
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };

  const users = () => {
    try { return JSON.parse(localStorage.getItem(UKEY) || '[]'); }
    catch { return []; }
  };
  const saveUsers = (list) => localStorage.setItem(UKEY, JSON.stringify(list));
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  function guestUsage() {
    try { return JSON.parse(localStorage.getItem(GKEY) || '{}'); }
    catch { return {}; }
  }

  function normalize(u) {
    if (!u.role) u.role = 'user';
    if (!u.plan) u.plan = 'free';
    if (!u.usage || !u.usage.date) u.usage = { date: todayKey(), count: 0 };
    if (!Array.isArray(u.notes)) u.notes = [];
    if (!Array.isArray(u.requests)) u.requests = [];
    return u;
  }

  function migrate() {
    const list = users();
    let changed = false;
    list.forEach((u) => {
      const before = `${u.role}|${u.plan}|${u.usage ? u.usage.date : ''}|${Array.isArray(u.notes)}|${Array.isArray(u.requests)}`;
      normalize(u);
      const after = `${u.role}|${u.plan}|${u.usage ? u.usage.date : ''}|${Array.isArray(u.notes)}|${Array.isArray(u.requests)}`;
      if (before !== after) changed = true;
    });
    // Migración del antiguo super administrador "admn" a "admin"
    const legacySuper = list.find((u) => u.username === 'admn');
    if (legacySuper && !list.some((u) => u.username === 'admin')) {
      legacySuper.username = 'admin';
      if (legacySuper.email === 'admn@aura.local') legacySuper.email = 'admin@aura.local';
      changed = true;
    }
    if (list.length && !list.some((u) => u.role === 'admin' || u.role === 'superadmin')) {
      list[0].role = 'admin';
      changed = true;
    }
    if (changed) saveUsers(list);
    return list;
  }

  function current() {
    if (!currentEmail) return null;
    const u = users().find((x) => x.email === currentEmail);
    return u ? normalize(u) : null;
  }

  function isPremium(u = current()) {
    return !!u && u.plan === 'premium' && (!u.premiumUntil || u.premiumUntil > Date.now());
  }

  function isAdmin(u = current()) {
    return !!u && (u.role === 'admin' || u.role === 'superadmin');
  }

  function isSuperAdmin(u = current()) {
    return !!u && u.role === 'superadmin';
  }

  function setSession(email) {
    localStorage.removeItem(SKEY);
    sessionStorage.removeItem(SKEY);
    localStorage.setItem(SKEY, JSON.stringify({ email, exp: Date.now() + SESSION_DAYS * DAY }));
  }

  function readSession() {
    const raw = localStorage.getItem(SKEY);
    if (raw) {
      try {
        const s = JSON.parse(raw);
        if (s && s.email) {
          if (!s.exp || s.exp > Date.now()) return s.email;
          localStorage.removeItem(SKEY);
          return null;
        }
      } catch { /* sesión antigua en texto plano */ }
      // Compatibilidad con sesiones guardadas antes de caducar (texto plano)
      const email = raw;
      setSession(email);
      return email;
    }
    return sessionStorage.getItem(SKEY) || null;
  }

  function restore() {
    const email = readSession();
    if (!email) {
      currentEmail = null;
      return null;
    }
    let target = users().find((u) => u.email === email);
    // Sesión antigua del super admin "admn"
    if (!target && email === 'admn@aura.local') {
      target = users().find((u) => u.username === 'admin');
      if (target) setSession(target.email);
    }
    currentEmail = target ? target.email : null;
    return target ? normalize(target) : null;
  }

  async function register({ name, email, pass }) {
    name = (name || '').trim();
    email = (email || '').trim().toLowerCase();
    if (!name) throw new Error('Escribe tu nombre.');
    if (!EMAIL_RE.test(email)) throw new Error('El email no es válido.');
    if (!pass || pass.length < MIN_PASS) throw new Error(`La contraseña debe tener al menos ${MIN_PASS} caracteres.`);
    const list = migrate();
    if (list.some((u) => u.email === email)) throw new Error('Ya existe una cuenta con ese email.');

    const user = {
      id: U.uid('usr'),
      name,
      email,
      pass: await U.sha256(pass + PEPPER),
      created: Date.now(),
      role: list.some((u) => u.role === 'admin' || u.role === 'superadmin') ? 'user' : 'admin',
      plan: 'free',
      premiumUntil: null,
      usage: { date: todayKey(), count: 0 },
      notes: [],
      requests: [],
    };
    list.push(user);
    saveUsers(list);
    currentEmail = email;
    setSession(email);
    return user;
  }

  async function login(identifier, pass) {
    identifier = (identifier || '').trim();

    // ---- Cuenta de super administrador (usuario: admin) ----
    if (identifier.toLowerCase() === SUPER.username) {
      const hash = await U.sha256((pass || '') + PEPPER);
      const list = migrate();
      let user = list.find((u) => u.username === SUPER.username);
      const valid = hash === SUPER.hash || (!!user && user.pass === hash);
      if (!valid) throw new Error('Contraseña incorrecta.');
      if (!user) {
        user = {
          id: U.uid('usr'),
          name: SUPER.name,
          email: SUPER.email,
          username: SUPER.username,
          pass: hash,
          created: Date.now(),
          role: 'superadmin',
          plan: 'premium',
          premiumUntil: null,
          usage: { date: todayKey(), count: 0 },
          notes: [],
          requests: [],
        };
        list.push(user);
      } else {
        user.role = 'superadmin';
        user.plan = 'premium';
        user.premiumUntil = null;
        user.pass = hash;
      }
      saveUsers(list);
      currentEmail = user.email;
      setSession(user.email);
      return user;
    }

    // ---- Cuenta normal por email ----
    const email = identifier.toLowerCase();
    const list = migrate();
    const user = list.find((u) => u.email === email);
    if (!user) throw new Error('No existe una cuenta con ese email o usuario.');
    const hash = await U.sha256((pass || '') + PEPPER);
    if (hash !== user.pass) throw new Error('Contraseña incorrecta.');
    currentEmail = email;
    setSession(email);
    return user;
  }

  function logout() {
    localStorage.removeItem(SKEY);
    sessionStorage.removeItem(SKEY);
    currentEmail = null;
  }

  /* ------------------- Límite diario ------------------- */
  function getQuota() {
    const u = current();
    if (u) {
      if (isPremium(u)) {
        return { premium: true, account: true, limit: Infinity, used: 0, remaining: Infinity };
      }
      const used = u.usage && u.usage.date === todayKey() ? u.usage.count : 0;
      return { premium: false, account: true, limit: FREE_LIMIT, used, remaining: Math.max(0, FREE_LIMIT - used) };
    }
    const g = guestUsage();
    const used = g.date === todayKey() ? g.count || 0 : 0;
    return { premium: false, account: false, limit: FREE_LIMIT, used, remaining: Math.max(0, FREE_LIMIT - used) };
  }

  function canGenerate() {
    return getQuota().remaining > 0;
  }

  function registerGeneration() {
    const u = current();
    if (u) {
      if (isPremium(u)) return;
      const list = users();
      const idx = list.findIndex((x) => x.email === u.email);
      if (idx < 0) return;
      const used = list[idx].usage && list[idx].usage.date === todayKey() ? list[idx].usage.count : 0;
      list[idx].usage = { date: todayKey(), count: used + 1 };
      saveUsers(list);
    } else {
      const g = guestUsage();
      const used = g.date === todayKey() ? g.count || 0 : 0;
      localStorage.setItem(GKEY, JSON.stringify({ date: todayKey(), count: used + 1 }));
    }
  }

  /* ------------------- Administración ------------------- */
  function requireAdmin() {
    if (!isAdmin()) throw new Error('Solo el administrador puede hacer esto.');
  }

  function requireSuperAdmin() {
    if (!isSuperAdmin()) throw new Error('Solo el super administrador puede hacer esto.');
  }

  function listUsers() {
    return users().map((u) => {
      const { pass, ...rest } = normalize(u);
      return rest;
    });
  }

  function setPremium(email, days) {
    requireAdmin();
    const list = users();
    const u = list.find((x) => x.email === email);
    if (!u) return null;
    if (days > 0) {
      const base = u.plan === 'premium' && u.premiumUntil && u.premiumUntil > Date.now() ? u.premiumUntil : Date.now();
      u.plan = 'premium';
      u.premiumUntil = base + days * DAY;
    } else {
      u.plan = 'free';
      u.premiumUntil = null;
    }
    saveUsers(list);
    return u;
  }

  function resetUsage(email) {
    requireAdmin();
    const list = users();
    const u = list.find((x) => x.email === email);
    if (!u) return;
    u.usage = { date: todayKey(), count: 0 };
    saveUsers(list);
  }

  function deleteUser(email) {
    requireAdmin();
    const list = users();
    const target = list.find((u) => u.email === email);
    if (!target) return;
    if (target.role === 'superadmin') throw new Error('La cuenta de super administrador no se puede eliminar.');
    if (target.role === 'admin' && !isSuperAdmin()) throw new Error('Solo el super administrador puede eliminar a otro administrador.');
    saveUsers(list.filter((u) => u.email !== email));
    if (currentEmail === email) logout();
  }

  function setRole(email, role) {
    requireSuperAdmin();
    const list = users();
    const u = list.find((x) => x.email === email);
    if (!u) return;
    if (u.role === 'superadmin') throw new Error('No puedes cambiar el rol del super administrador.');
    u.role = role === 'admin' ? 'admin' : 'user';
    saveUsers(list);
  }

  function resetAllUsage() {
    requireSuperAdmin();
    const list = users();
    list.forEach((u) => { u.usage = { date: todayKey(), count: 0 }; });
    saveUsers(list);
    localStorage.removeItem(GKEY);
  }

  function addNote(email, text) {
    requireAdmin();
    const list = users();
    const u = list.find((x) => x.email === email);
    if (!u) return;
    normalize(u);
    u.notes.push({ id: U.uid('note'), text, at: Date.now(), by: currentEmail });
    saveUsers(list);
  }

  function requestPremium(message = 'Quiero activar el plan Premium.') {
    const u = current();
    if (!u) throw new Error('Crea una cuenta para solicitar Premium.');
    if (isPremium(u)) throw new Error('Ya tienes el plan Premium.');
    const list = users();
    const target = list.find((x) => x.email === u.email);
    normalize(target);
    if (target.requests.some((r) => r.status === 'pending')) throw new Error('Ya tienes una solicitud pendiente.');
    target.requests.push({ id: U.uid('req'), at: Date.now(), status: 'pending', message });
    saveUsers(list);
  }

  function pendingRequests() {
    const out = [];
    users().forEach((raw) => {
      const u = normalize(raw);
      u.requests.filter((r) => r.status === 'pending').forEach((r) => {
        out.push({ email: u.email, name: u.name, id: r.id, at: r.at, message: r.message });
      });
    });
    return out.sort((a, b) => b.at - a.at);
  }

  function resolveRequest(email, requestId, approve) {
    requireAdmin();
    const list = users();
    const u = list.find((x) => x.email === email);
    if (!u) return;
    normalize(u);
    const req = u.requests.find((r) => r.id === requestId);
    if (!req) return;
    req.status = approve ? 'approved' : 'rejected';
    req.resolvedAt = Date.now();
    if (approve) {
      const base = u.plan === 'premium' && u.premiumUntil && u.premiumUntil > Date.now() ? u.premiumUntil : Date.now();
      u.plan = 'premium';
      u.premiumUntil = base + PREMIUM_DAYS * DAY;
    }
    saveUsers(list);
  }

  migrate();
  restore();

  return {
    FREE_LIMIT,
    PREMIUM_DAYS,
    MIN_PASS,
    get current() { return current(); },
    todayKey, isPremium, isAdmin, isSuperAdmin,
    register, login, logout, restore,
    getQuota, canGenerate, registerGeneration,
    listUsers, setPremium, resetUsage, deleteUser, addNote, setRole, resetAllUsage,
    requestPremium, pendingRequests, resolveRequest,
  };
})();
