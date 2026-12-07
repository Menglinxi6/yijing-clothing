(() => {
  const USER_KEY = window.ADMIN_USER_KEY || "yijing_admin_user";
  const API_BASE = window.ADMIN_API_BASE || "";

  function getAdmin() {
    try {
      return JSON.parse(localStorage.getItem(USER_KEY) || "null");
    } catch {
      return null;
    }
  }

  function setAdmin(user) {
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  }

  function clearAdmin() {
    localStorage.removeItem(USER_KEY);
  }

  async function api(url, options = {}) {
    const user = getAdmin();
    const headers = {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    };
    if (user?.id) headers["x-user-id"] = String(user.id);

    const res = await fetch(API_BASE + url, {
      ...options,
      headers,
      body: options.body != null ? JSON.stringify(options.body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.code !== 0) {
      const err = new Error(data.message || `请求失败(${res.status})`);
      err.status = res.status;
      throw err;
    }
    return data.data;
  }

  function toast(msg) {
    const el = document.getElementById("toast");
    if (!el) {
      alert(msg);
      return;
    }
    el.textContent = msg;
    el.classList.add("show");
    setTimeout(() => el.classList.remove("show"), 1600);
  }

  function formatTime(v) {
    if (!v) return "—";
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) return String(v);
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(
      d.getMinutes()
    )}`;
  }

  window.AdminAPI = { getAdmin, setAdmin, clearAdmin, api, toast, formatTime };
})();
