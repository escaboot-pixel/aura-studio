/* =========================================================
   AURA Studio · Cuentas (locales)
   ========================================================= */
window.Auth = (() => {
  const UKEY = 'aura_users_v1';
  const SKEY = 'aura_session_v1';
  const PEPPER = '::aura-studio';

  let current = null;

  const users = () => {
    try { return JSON.parse(localStorage.getItem(UKEY) || '[]'); }
    catch { return []; }
  };
  const saveUsers = (list) => localStorage.setItem(UKEY, JSON.stringify(list));

  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  function setSession(email, remember = true) {
    localStorage.removeItem(SKEY);
    sessionStorage.removeItem(SKEY);
    (remember ? localStorage : sessionStorage).setItem(SKEY, email);
  }

  function restore() {
    const email = localStorage.getItem(SKEY) || sessionStorage.getItem(SKEY);
    current = email ? users().find((u) => u.email === email) || null : null;
    return current;
  }

  async function register({ name, email, pass }) {
    name = (name || '').trim();
    email = (email || '').trim().toLowerCase();
    if (!name) throw new Error('Escribe tu nombre.');
    if (!EMAIL_RE.test(email)) throw new Error('El email no es válido.');
    if (!pass || pass.length < 4) throw new Error('La contraseña debe tener al menos 4 caracteres.');
    const list = users();
    if (list.some((u) => u.email === email)) throw new Error('Ya existe una cuenta con ese email.');

    const user = {
      id: U.uid('usr'),
      name,
      email,
      pass: await U.sha256(pass + PEPPER),
      created: Date.now(),
    };
    list.push(user);
    saveUsers(list);
    current = user;
    setSession(email, true);
    return user;
  }

  async function login(email, pass) {
    email = (email || '').trim().toLowerCase();
    const user = users().find((u) => u.email === email);
    if (!user) throw new Error('No existe una cuenta con ese email.');
    const hash = await U.sha256((pass || '') + PEPPER);
    if (hash !== user.pass) throw new Error('Contraseña incorrecta.');
    current = user;
    setSession(email, true);
    return user;
  }

  function logout() {
    localStorage.removeItem(SKEY);
    sessionStorage.removeItem(SKEY);
    current = null;
  }

  restore();

  return {
    get current() { return current; },
    register, login, logout, restore,
  };
})();
