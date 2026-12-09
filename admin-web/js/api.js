(() => {
  const USER_KEY = window.ADMIN_USER_KEY || "yijing_admin_user";
  const FRONT_KEY = "yijing_user";
  const API_BASE = window.ADMIN_API_BASE || "";

  function getAdmin() {
    try {
      return JSON.parse(localStorage.getItem(USER_KEY) || "null");
    } catch {
      return null;
    }
  }

  /** 后台登录后同步前台登录态，但不把后台权限写进前台 */
  function syncFrontUser(user) {
    if (!user?.id) return;
    const frontSafe = {
      id: user.id,
      nickname: user.nickname,
      account: user.account,
      avatar: user.avatar || null,
      is_merchant: Number(user.is_merchant) || 0,
      is_admin: 0,
      can_admin: false,
      permissions: [],
      roles: [],
    };
    try {
      const prev = JSON.parse(localStorage.getItem(FRONT_KEY) || "null") || {};
      localStorage.setItem(FRONT_KEY, JSON.stringify({ ...prev, ...frontSafe }));
    } catch (_) {
      localStorage.setItem(FRONT_KEY, JSON.stringify(frontSafe));
    }
  }

  function setAdmin(user) {
    localStorage.setItem(USER_KEY, JSON.stringify(user));
    syncFrontUser(user);
  }

  function clearAdmin() {
    localStorage.removeItem(USER_KEY);
    // 退出后台时一并清前台态，避免权限残留
    localStorage.removeItem(FRONT_KEY);
  }

  async function api(url, options = {}) {
    const user = getAdmin();
    const headers = {
      "Content-Type": "application/json",
      "x-admin-client": "1",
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

  /** multipart（轮播图片上传等），不要手动设 Content-Type */
  async function apiForm(url, formData, method = "POST") {
    const user = getAdmin();
    const headers = {
      "x-admin-client": "1",
    };
    if (user?.id) headers["x-user-id"] = String(user.id);
    const res = await fetch(API_BASE + url, {
      method,
      headers,
      body: formData,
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

  window.AdminAPI = {
    getAdmin,
    setAdmin,
    clearAdmin,
    syncFrontUser,
    api,
    apiForm,
    toast,
    formatTime,
  };
})();
