/* =========================================================
   AURA Studio · Cuentas, planes y administración (local)
   ========================================================= */
window.Auth = (() => {
  const UKEY = 'aura_users_v1';
  const SKEY = 'aura_session_v1';
  const GKEY = 'aura_guest_usage_v1';
  const PEPPER = '::aura-studio';
  const FREE_LIMIT = 3;
  const PREMIUM_DAYS = 365;
  const DAY = 86400000;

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
    if (list.length && !list.some((u) => u.role === 'admin')) {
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
    return !!u && u.role === 'admin';
  }

  function setSession(email) {
    localStorage.removeItem(SKEY);
    sessionStorage.removeItem(SKEY);
    localStorage.setItem(SKEY, email);
  }

  function restore() {
    currentEmail = localStorage.getItem(SKEY) || sessionStorage.getItem(SKEY) || null;
    return current();
  }

  async function register({ name, email, pass }) {
    name = (name || '').trim();
    email = (email || '').trim().toLowerCase();
    if (!name) throw new Error('Escribe tu nombre.');
    if (!EMAIL_RE.test(email)) throw new Error('El email no es válido.');
    if (!pass || pass.length < 4) throw new Error('La contraseña debe tener al menos 4 caracteres.');
    const list = migrate();
    if (list.some((u) => u.email === email)) throw new Error('Ya existe una cuenta con ese email.');

    const user = {
      id: U.uid('usr'),
      name,
      email,
      pass: await U.sha256(pass + PEPPER),
      created: Date.now(),
      role: list.some((u) => u.role === 'admin') ? 'user' : 'admin',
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

  async function login(email, pass) {
    email = (email || '').trim().toLowerCase();
    const list = migrate();
    const user = list.find((u) => u.email === email);
    if (!user) throw new Error('No existe una cuenta con ese email.');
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
    saveUsers(users().filter((u) => u.email !== email));
    if (currentEmail === email) logout();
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
    get current() { return current(); },
    todayKey, isPremium, isAdmin,
    register, login, logout, restore,
    getQuota, canGenerate, registerGeneration,
    listUsers, setPremium, resetUsage, deleteUser, addNote,
    requestPremium, pendingRequests, resolveRequest,
  };
})();
