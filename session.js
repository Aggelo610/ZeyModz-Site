(() => {
  const key = 'auroraToken';
  const expiryKey = 'auroraTokenExpiresAt';
  const DAY = 24 * 60 * 60 * 1000;

  function clear() {
    localStorage.removeItem(key);
    localStorage.removeItem(expiryKey);
    sessionStorage.removeItem(key);
  }

  function set(token, expiresAt) {
    if (typeof token !== 'string' || !token) return clear();
    const expiry = Number(expiresAt) || Date.now() + DAY;
    if (!Number.isFinite(expiry) || expiry <= Date.now()) return clear();
    localStorage.setItem(key, token);
    localStorage.setItem(expiryKey, String(expiry));
    sessionStorage.removeItem(key);
  }

  function get() {
    let token = localStorage.getItem(key);
    let expiry = Number(localStorage.getItem(expiryKey));
    if (!token) {
      token = sessionStorage.getItem(key);
      if (token) {
        set(token, Date.now() + DAY);
        expiry = Number(localStorage.getItem(expiryKey));
      }
    }
    if (!token || !Number.isFinite(expiry) || expiry <= Date.now()) {
      clear();
      return '';
    }
    return token;
  }

  window.MedusaSession = Object.freeze({ set, get, clear });
})();
