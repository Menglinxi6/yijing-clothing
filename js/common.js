const API_BASE = "";

/** 各页业务父级：点 ← 按这条链路回，不跟浏览器历史乱撤（尤其避开地图选点） */
const PAGE_PARENT = {
  "/pages/publish.html": "/pages/community.html",
  "/pages/post-detail.html": "/pages/community.html",
  "/pages/user-home.html": "/pages/mine.html",
  "/pages/merchant-works.html": "/pages/share.html",
  "/pages/merchant-home.html": "/pages/share.html",
  "/pages/merchant-reviews.html": "/pages/share.html",
  "/pages/order-detail.html": "/pages/my-orders.html",
  "/pages/chat-room.html": "/pages/chat.html",
  "/pages/map-picker.html": "/pages/home.html",
  "/pages/ai-outfit.html": "/pages/home.html",
  "/pages/image-manage.html": "/pages/mine.html",
  "/pages/butler-book.html": "/pages/share.html",
  "/pages/pay.html": "/pages/my-orders.html",
  "/pages/review.html": "/pages/my-orders.html",
  "/pages/my-posts.html": "/pages/mine.html",
  "/pages/my-orders.html": "/pages/mine.html",
  "/pages/my-location.html": "/pages/mine.html",
  "/pages/profile.html": "/pages/mine.html",
  "/pages/upgrade-butler.html": "/pages/mine.html",
  "/pages/butler-service.html": "/pages/mine.html",
  "/pages/customer-orders.html": "/pages/mine.html",
  "/pages/admin.html": "/pages/mine.html",
  "/pages/my-likes.html": "/pages/mine.html",
  "/pages/my-favorites.html": "/pages/mine.html",
  "/pages/customer-chat.html": "/pages/chat.html",
};

/**
 * 给跳转链接带上 from=来源页，返回时走 goBack 就能回到正确页面。
 * from 只接受站内路径（以 / 开头），忽略 cloth/ai 这类语义标记。
 */
function withFrom(path, from) {
  const src = from != null ? from : location.pathname + location.search;
  try {
    const u = new URL(String(path || ""), location.origin);
    if (!u.searchParams.has("from")) {
      const f = String(src || "").split("#")[0];
      if (f.startsWith("/") && !f.includes("map-picker")) {
        u.searchParams.set("from", f);
      }
    }
    return u.pathname + u.search + u.hash;
  } catch (_) {
    return path;
  }
}

function isSafeAppPath(path) {
  if (!path || typeof path !== "string") return false;
  const p = path.trim();
  if (!p.startsWith("/") || p.startsWith("//")) return false;
  if (/^[a-z]+:/i.test(p)) return false;
  return true;
}

/** 只允许站内相对路径 */
function normalizeAppUrl(url, fallback = "/pages/home.html") {
  try {
    if (url == null || url === "") return fallback;
    let raw = String(url).trim();
    if (raw.startsWith("/")) {
      return isSafeAppPath(raw.split("#")[0]) ? raw : fallback;
    }
    const u = new URL(raw, location.origin);
    if (u.origin !== location.origin) return fallback;
    return u.pathname + u.search + u.hash;
  } catch (_) {
    return fallback;
  }
}

function defaultBackUrl() {
  return PAGE_PARENT[location.pathname] || "/pages/home.html";
}

function isMapPickerUrl(url) {
  return String(url || "").includes("/pages/map-picker.html");
}

/**
 * 业务返回：优先 ?from=，否则父级映射。
 * 使用 location.replace，避免「返回」后再前进又绕回地图。
 */
function goBack(fallback) {
  const params = new URLSearchParams(location.search);
  let target = null;
  const from = params.get("from");
  // 只认站内路径；忽略 from=cloth / from=ai 等语义标记，避免被解析成错误地址
  if (from && String(from).startsWith("/")) {
    const n = normalizeAppUrl(from, null);
    if (n && !isMapPickerUrl(n)) target = n;
  }
  if (!target) target = normalizeAppUrl(fallback || defaultBackUrl());
  if (isMapPickerUrl(target)) target = "/pages/home.html";
  location.replace(target);
}

/** 打开地图选点（临时工具页，用 replace，不污染返回栈） */
function openMapPicker({ returnTo, mode = "butler", orderId = "" } = {}) {
  const ret = normalizeAppUrl(
    returnTo || location.pathname + location.search,
    location.pathname
  );
  const q = new URLSearchParams();
  q.set("mode", mode || "butler");
  q.set("return", ret);
  if (orderId) q.set("orderId", String(orderId));
  location.replace(`/pages/map-picker.html?${q.toString()}`);
}

/** 离开地图：回到业务页（确认带 picked=1；取消不带） */
function leaveMapPicker(returnTo, { picked = false, orderId = "" } = {}) {
  const url = new URL(
    normalizeAppUrl(returnTo, defaultBackUrl()),
    location.origin
  );
  if (orderId) url.searchParams.set("id", orderId);
  if (picked) url.searchParams.set("picked", "1");
  else url.searchParams.delete("picked");
  location.replace(url.pathname + url.search);
}

function getUser() {
  try {
    return JSON.parse(localStorage.getItem("yijing_user") || "null");
  } catch {
    return null;
  }
}

/** 对外只展示大概位置：城市 + 区/县，不露门牌路名 */
function extractDistrict(address) {
  const a = String(address || "");
  // 优先取「xx市」后面的区/县，避免把「河北省保定市莲池区」整段当成区名
  const afterCity = a.match(/市([\u4e00-\u9fff]{1,6}(?:区|县|旗))/);
  if (afterCity) return afterCity[1];
  const m = a.match(/([\u4e00-\u9fff]{1,6}(?:区|县|旗))/);
  return m ? m[1] : "";
}

function formatRoughLocation(city, address, distanceKm) {
  const c = String(city || "").trim();
  const district = extractDistrict(address);
  let text = c || "";
  if (district && !text.includes(district.replace(/(区|县|旗)$/, ""))) {
    text = text ? `${text} · ${district}` : district;
  }
  if (!text) {
    const rough = String(address || "")
      .replace(/[^\u4e00-\u9fff省市区县镇]/g, "")
      .slice(0, 18);
    text = rough || "附近";
  }
  if (distanceKm != null && distanceKm !== "" && Number.isFinite(Number(distanceKm))) {
    text += ` · ${Number(distanceKm)}km`;
  }
  return text;
}

function renderPostLocHtml(city, address, distanceKm, className = "post-loc") {
  if (!String(city || "").trim() && !String(address || "").trim()) return "";
  const text = formatRoughLocation(city, address, distanceKm);
  if (!text) return "";
  const safe = String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
  return `<div class="${className}">📍 ${safe}</div>`;
}

let presenceTimer = null;
async function pingPresence() {
  const user = getUser();
  if (!user?.id) return;
  try {
    await fetch(API_BASE + "/api/presence/ping", {
      method: "POST",
      headers: { "x-user-id": String(user.id) },
    });
  } catch (_) {}
}

function startPresencePing() {
  if (presenceTimer) return;
  pingPresence();
  presenceTimer = setInterval(pingPresence, 20000);
}

function setUser(user) {
  localStorage.setItem("yijing_user", JSON.stringify(user));
  startPresencePing();
}

function clearUser() {
  localStorage.removeItem("yijing_user");
}

function requireLogin() {
  const user = getUser();
  if (!user || !user.id) {
    location.href = "/index.html";
    return null;
  }
  startPresencePing();
  return user;
}

/* ---------- 全局反馈：运行中指示条 + 统一提示 ---------- */
let __busyCount = 0;

function ensureGlobalUi() {
  if (typeof document === "undefined" || !document.body) return null;
  let bar = document.getElementById("g-busy-bar");
  if (!bar) {
    bar = document.createElement("div");
    bar.id = "g-busy-bar";
    bar.style.cssText =
      "position:fixed;top:0;left:0;height:3px;width:0;background:#2f4a3c;z-index:9999;" +
      "transition:width .25s ease,opacity .25s ease;opacity:0;pointer-events:none";
    document.body.appendChild(bar);
  }
  let chip = document.getElementById("g-busy-chip");
  if (!chip) {
    chip = document.createElement("div");
    chip.id = "g-busy-chip";
    chip.textContent = "运行中…";
    chip.style.cssText =
      "position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:9999;" +
      "background:rgba(21,32,25,.88);color:#fff;font-size:12px;padding:6px 14px;" +
      "border-radius:999px;opacity:0;pointer-events:none;transition:opacity .2s ease";
    document.body.appendChild(chip);
  }
  let toast = document.getElementById("g-toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "g-toast";
    toast.style.cssText =
      "position:fixed;left:50%;bottom:72px;transform:translateX(-50%) translateY(12px);" +
      "z-index:10000;background:#152019;color:#fff;font-size:14px;padding:10px 18px;" +
      "border-radius:999px;max-width:82vw;text-align:center;opacity:0;pointer-events:none;" +
      "transition:opacity .2s ease,transform .2s ease;box-shadow:0 6px 18px rgba(0,0,0,.18)";
    document.body.appendChild(toast);
  }
  return { bar, chip, toast };
}

/** 全局提示（所有页面通用，不依赖页面自己的 #toast） */
function normalizeFrontendToast(msg) {
  const text = String(msg || "");
  return /对话失败|请求失败|网络错误|请求超时|暂时|失败|Unexpected token|<|failed/i.test(text)
    ? "操作暂时失败，请稍后重试"
    : text;
}

function showToast(msg, type = "info", ms = 1800) {
  if (type === "error" && location.pathname.includes("ai-outfit")) return;
  if (type === "error" && !window.__userInteracted) return;
  const ui = ensureGlobalUi();
  if (!ui || !msg) return;
  const el = ui.toast;
  el.textContent = normalizeFrontendToast(msg);
  el.style.background = type === "error" ? "#b03a2e" : type === "ok" ? "#1f6b54" : "#152019";
  el.style.opacity = "1";
  el.style.transform = "translateX(-50%) translateY(0)";
  clearTimeout(el.__t);
  el.__t = setTimeout(() => {
    el.style.opacity = "0";
    el.style.transform = "translateX(-50%) translateY(12px)";
  }, ms);
}

function uiBusyStart() {
  const ui = ensureGlobalUi();
  if (!ui) return;
  __busyCount += 1;
  ui.bar.style.opacity = "1";
  ui.bar.style.width = Math.min(90, 30 + __busyCount * 20) + "%";
  ui.chip.style.opacity = "1";
}

function uiBusyEnd() {
  const ui = ensureGlobalUi();
  if (!ui) return;
  __busyCount = Math.max(0, __busyCount - 1);
  if (__busyCount > 0) return;
  ui.bar.style.width = "100%";
  setTimeout(() => {
    ui.bar.style.opacity = "0";
    ui.bar.style.width = "0";
    ui.chip.style.opacity = "0";
  }, 180);
}

if (typeof document !== "undefined") {
  // 页面跳转（点链接/按钮触发 location 跳转）时给出「运行中」反馈，避免点了没反应
  document.addEventListener(
    "click",
    (e) => {
      const a = e.target.closest && e.target.closest("a[href]");
      if (a && a.getAttribute("href") && !a.getAttribute("href").startsWith("#")) {
        const href = a.getAttribute("href");
        if (/^https?:\/\//i.test(href) && !href.startsWith(location.origin)) return;
        if (a.target === "_blank") return;
        uiBusyStart();
        setTimeout(uiBusyEnd, 3000);
      }
    },
    true
  );
  // 兜底：任何未捕获的 Promise 错误都给出提示，不再静默失败
  window.addEventListener("unhandledrejection", (ev) => {
    // 接口失败已在 api() 里按需提示，这里不再重复弹「失败」，避免一打开页面就弹错
    if (ev && typeof ev.preventDefault === "function") ev.preventDefault();
  });
}

const apiSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function isRetryableApiError(err, data) {
  if (err) return true;
  const message = String(data?.message || "");
  const text = String(data?.data?.ai_error || "");
  return /对话失败|请求失败|网络错误|请求超时|暂时|失败/.test(message) || /对话失败|请求失败|网络错误|请求超时|暂时|失败/.test(text);
}

async function api(url, options = {}) {
  uiBusyStart();
  let lastError = null;
  try {
    const user = getUser();
    const headers = Object.assign({}, options.headers || {});
    if (user?.id) headers["x-user-id"] = String(user.id);
    if (!(options.body instanceof FormData) && options.body && typeof options.body === "object") {
      headers["Content-Type"] = "application/json";
      options.body = JSON.stringify(options.body);
    }
    for (let attempt = 0; attempt < 2; attempt++) {
      let networkError = null;
      let data = null;
      try {
        const res = await fetch(API_BASE + url, { ...options, headers });
        data = await res.json().catch(() => ({ code: 1, message: "网络错误" }));
        if (res.status >= 500 && data.code !== 0) networkError = new Error(data.message || "请求失败");
      } catch (err) {
        networkError = err;
      }
      if (data?.code === 401) {
        clearUser();
        location.href = "/index.html";
        throw new Error(data.message || "未登录");
      }
      if (data?.code === 0) return data.data;
      lastError = networkError || new Error(data?.message || "请求失败");
      if (attempt === 0 && (networkError || isRetryableApiError(null, data))) {
        await apiSleep(500);
        continue;
      }
      throw lastError;
    }
    throw lastError || new Error("请求失败");
  } catch (err) {
    // 只有调用方显式传入 toast:true 时才弹全局提示，避免页面初始化/后台重试误报
    if (options.toast === true && !options.silent) {
      showToast(err?.message || "请求失败", "error", 2400);
    }
    throw err;
  } finally {
    uiBusyEnd();
  }
}

function formatTime(value) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value).slice(0, 16);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** 常见城市名（可无「市」后缀），用于从搜索词里识别 */
const KNOWN_CITIES = [
  "北京", "上海", "天津", "重庆",
  "石家庄", "保定", "唐山", "秦皇岛", "邯郸", "邢台", "张家口", "承德", "沧州", "廊坊", "衡水",
  "太原", "大同", "济南", "青岛", "郑州", "洛阳", "西安", "武汉", "长沙", "南京", "苏州", "杭州",
  "合肥", "福州", "厦门", "南昌", "广州", "深圳", "珠海", "佛山", "东莞", "南宁", "海口",
  "成都", "重庆", "贵阳", "昆明", "拉萨", "兰州", "西宁", "银川", "乌鲁木齐", "呼和浩特",
  "沈阳", "大连", "长春", "哈尔滨", "宁波", "温州", "无锡", "常州", "徐州", "烟台", "潍坊",
  "临沂", "淄博", "济宁", "泰安", "威海", "德州", "聊城", "滨州", "菏泽",
];

/** 从详细地址/搜索词里抽出城市名，用于地区筛选 */
function extractCity(address, fallbackCity) {
  const normalize = (raw) => {
    let s = String(raw || "").trim();
    if (!s) return "";
    s = s.replace(/^中国/, "");
    const direct = s.match(/(北京|上海|天津|重庆)市?/);
    if (direct) return `${direct[1]}市`;
    // 「河北省保定市」→ 保定市
    const afterProv = s.match(/(?:省|自治区)([\u4e00-\u9fa5]{2,8}(?:市|州|盟|地区))/);
    if (afterProv) return afterProv[1];
    const withSuffix = s.match(/([\u4e00-\u9fa5]{2,8}(?:市|州|盟|地区))/);
    if (withSuffix) return withSuffix[1];
    // 「石家庄 勒泰」这种搜索词：没有「市」也能识别
    for (const name of KNOWN_CITIES) {
      if (s.includes(name)) return name.endsWith("市") ? name : `${name}市`;
    }
    return "";
  };

  const fromHint = normalize(fallbackCity);
  if (fromHint) return fromHint;
  if (fallbackCity && String(fallbackCity).trim()) {
    const h = String(fallbackCity).trim().replace(/省$/, "");
    if (h && !/[省市州盟]$/.test(h) && !h.endsWith("地区")) return `${h}市`;
  }
  return normalize(address);
}

function readPickedLocation(maxAgeMs = 30 * 60 * 1000) {
  try {
    const raw = localStorage.getItem("yijing_picked_address");
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data?.address) return null;
    if (maxAgeMs && data.ts && Date.now() - data.ts > maxAgeMs) return null;
    const city = extractCity(data.address, data.city);
    return {
      address: String(data.address).trim(),
      city,
      lng: data.lng != null && data.lng !== "" ? Number(data.lng) : null,
      lat: data.lat != null && data.lat !== "" ? Number(data.lat) : null,
      ts: data.ts || Date.now(),
    };
  } catch (_) {
    return null;
  }
}

function clearPickedLocation() {
  try {
    localStorage.removeItem("yijing_picked_address");
  } catch (_) {}
}

/** 去地图选点前暂存表单，返回后恢复（localStorage，避免跳页后丢失） */
function savePageDraft(key, data) {
  const payload = JSON.stringify({ ...(data || {}), ts: Date.now() });
  try {
    localStorage.setItem("yijing_draft_" + key, payload);
  } catch (_) {}
  try {
    sessionStorage.setItem("yijing_draft_" + key, payload);
  } catch (_) {}
}

function readPageDraft(key, maxAgeMs = 2 * 60 * 60 * 1000) {
  try {
    const raw =
      localStorage.getItem("yijing_draft_" + key) ||
      sessionStorage.getItem("yijing_draft_" + key);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data) return null;
    if (maxAgeMs && data.ts && Date.now() - data.ts > maxAgeMs) return null;
    return data;
  } catch (_) {
    return null;
  }
}

function clearPageDraft(key) {
  try {
    localStorage.removeItem("yijing_draft_" + key);
  } catch (_) {}
  try {
    sessionStorage.removeItem("yijing_draft_" + key);
  } catch (_) {}
}

const USER_GEO_KEY = "yijing_user_geo";

function saveUserGeo(data) {
  const payload = {
    lng: Number(data.lng),
    lat: Number(data.lat),
    address: String(data.address || "").trim(),
    city: extractCity(data.address, data.city),
    rough: Boolean(data.rough),
    source: String(data.source || ""),
    ts: Date.now(),
  };
  if (!Number.isFinite(payload.lng) || !Number.isFinite(payload.lat)) return null;
  try {
    localStorage.setItem(USER_GEO_KEY, JSON.stringify(payload));
  } catch (_) {}
  return payload;
}

function readUserGeo(maxAgeMs = 24 * 60 * 60 * 1000) {
  try {
    const raw = localStorage.getItem(USER_GEO_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || !Number.isFinite(Number(data.lng)) || !Number.isFinite(Number(data.lat))) {
      return null;
    }
    if (maxAgeMs && data.ts && Date.now() - data.ts > maxAgeMs) return null;
    return {
      lng: Number(data.lng),
      lat: Number(data.lat),
      address: data.address || "",
      city: data.city || extractCity(data.address || ""),
      rough: Boolean(data.rough),
      source: data.source || "",
      ts: data.ts || Date.now(),
    };
  } catch (_) {
    return null;
  }
}

function geoQuery(extra = {}) {
  const g = readUserGeo();
  const q = new URLSearchParams();
  const skip = new Set(["不限", "全部", ""]);
  Object.keys(extra || {}).forEach((k) => {
    const v = String(extra[k] ?? "").trim();
    if (!v || skip.has(v)) return;
    q.set(k, v);
  });
  const hasRegion =
    q.has("province") || q.has("city") || q.has("district");
  // 没选省市区时，才用定位+服务半径
  if (g && !hasRegion) {
    q.set("lng", String(g.lng));
    q.set("lat", String(g.lat));
    q.set("nearby", "1");
  }
  const s = q.toString();
  return s ? `?${s}` : "";
}

function ensureLightbox() {
  if (document.getElementById("img-lightbox")) return;
  const box = document.createElement("div");
  box.id = "img-lightbox";
  box.className = "img-lightbox";
  box.hidden = true;
  box.innerHTML = `
    <button type="button" class="img-lightbox__close" aria-label="关闭">×</button>
    <img class="img-lightbox__img" alt="预览大图" />
  `;
  document.body.appendChild(box);
  box.addEventListener("click", (e) => {
    if (e.target === box || e.target.classList.contains("img-lightbox__close")) {
      closeLightbox();
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeLightbox();
  });
}

function openLightbox(src) {
  if (!src) return;
  ensureLightbox();
  const box = document.getElementById("img-lightbox");
  const img = box.querySelector(".img-lightbox__img");
  img.src = src;
  box.hidden = false;
  document.body.style.overflow = "hidden";
}

function closeLightbox() {
  const box = document.getElementById("img-lightbox");
  if (!box) return;
  box.hidden = true;
  const img = box.querySelector(".img-lightbox__img");
  if (img) img.removeAttribute("src");
  document.body.style.overflow = "";
}

function bindImageZoom(root = document) {
  ensureLightbox();
  if (root.__zoomBound) return;
  root.__zoomBound = true;
  root.addEventListener("click", (e) => {
    const img = e.target.closest("img");
    if (!img) return;
    if (img.closest(".img-lightbox")) return;
    if (img.closest("button, a, .avatar, .upload-box, .review-upload__item")) return;
    const src = img.currentSrc || img.src;
    if (!src || src.startsWith("data:")) return;
    // 太小的装饰图不放大
    if (img.naturalWidth && img.naturalWidth < 40) return;
    e.preventDefault();
    e.stopPropagation();
    openLightbox(src);
  }, true);
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      bindImageZoom(document);
      startPresencePing();
    });
  } else {
    bindImageZoom(document);
    startPresencePing();
  }
}

function getUnreadCache() {
  return Number(sessionStorage.getItem("yijing_unread") || 0) || 0;
}

function setUnreadCache(n) {
  sessionStorage.setItem("yijing_unread", String(Math.max(0, Number(n) || 0)));
}

function bottomNav(active, unreadCount) {
  // 首页 / 管家 / 分享 / 消息 / 我的（未读角标挂在「消息」）
  const unread = unreadCount == null ? getUnreadCache() : Number(unreadCount) || 0;
  const items = [
    { key: "home", href: "/pages/home.html", label: "首页", icon: "⌂" },
    { key: "butler", href: "/pages/share.html", label: "管家", icon: "◎" },
    { key: "community", href: "/pages/community.html", label: "分享", icon: "✦" },
    { key: "chat", href: "/pages/chat.html", label: "消息", icon: "✎", badge: true },
    { key: "mine", href: "/pages/mine.html", label: "我的", icon: "☺" },
  ];
  const map = { share: "butler" };
  const current = map[active] || active;
  return `<nav class="tabbar tabbar--5">${items
    .map((item) => {
      const showBadge = item.badge && unread > 0;
      const badgeText = unread > 99 ? "99+" : `${unread}`;
      return `<a class="tabbar__item ${item.key === current ? "is-active" : ""}" href="${item.href}">
          <span class="tabbar__icon-wrap">
            <span class="tabbar__icon">${item.icon}</span>
            ${showBadge ? `<span class="tabbar__badge">${badgeText}</span>` : ""}
          </span>
          <span>${item.label}</span>
        </a>`;
    })
    .join("")}</nav>`;
}

async function refreshUnreadBadge() {
  try {
    const data = await api("/api/conversations/unread-total");
    const count = Number(data?.count || 0);
    setUnreadCache(count);
    document.querySelectorAll(".tabbar__item").forEach((item) => {
      const label = item.querySelector("span:last-child");
      if (!label || label.textContent.trim() !== "消息") return;
      let wrap = item.querySelector(".tabbar__icon-wrap");
      if (!wrap) {
        const icon = item.querySelector(".tabbar__icon");
        if (!icon) return;
        wrap = document.createElement("span");
        wrap.className = "tabbar__icon-wrap";
        icon.replaceWith(wrap);
        wrap.appendChild(icon);
      }
      let badge = wrap.querySelector(".tabbar__badge");
      if (count > 0) {
        if (!badge) {
          badge = document.createElement("span");
          badge.className = "tabbar__badge";
          wrap.appendChild(badge);
        }
        badge.textContent = count > 99 ? "99+" : `${count}`;
      } else if (badge) {
        badge.remove();
      }
    });
    return count;
  } catch (_) {
    return getUnreadCache();
  }
}

async function mountBottomNav(active, elId = "tabbar") {
  const el = document.getElementById(elId);
  if (!el) return;
  el.innerHTML = bottomNav(active, getUnreadCache());
  await refreshUnreadBadge();
}

/** 给「我的」类菜单项挂/清角标；count>0 才显示（微信样式：右侧小红圆点） */
function setMenuBadge(el, count, { text, right = "30px", top = "50%", offsetY = "-50%" } = {}) {
  if (!el) return;
  const n = Math.max(0, Number(count) || 0);
  let badge = el.querySelector(".menu-badge");
  if (n <= 0) {
    if (badge) badge.remove();
    return;
  }
  if (!badge) {
    if (getComputedStyle(el).position === "static") el.style.position = "relative";
    badge = document.createElement("span");
    badge.className = "menu-badge";
    badge.style.cssText =
      `position:absolute;top:${top};right:${right};transform:translateY(${offsetY});` +
      "min-width:16px;height:16px;line-height:16px;padding:0 4px;" +
      "background:#fa5151;color:#fff;font-size:10px;font-weight:600;" +
      "border-radius:999px;text-align:center;white-space:nowrap;" +
      "box-sizing:border-box;display:inline-block;z-index:2";
    el.appendChild(badge);
  }
  badge.textContent = text || (n > 99 ? "99+" : String(n));
}

function escapeHtml(str) {  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** 帖子媒体区：无图/视频/纯文字时不渲染 */
function postMediaHtml(p) {
  const url = p?.media_url;
  const type = p?.media_type;
  if (!url || type === "text") return "";
  if (type === "video") {
    return `<div class="post-card__media"><video src="${url}" controls playsinline preload="metadata"></video></div>`;
  }
  return `<div class="post-card__media"><img src="${url}" alt="穿搭" /></div>`;
}

function commentBlockHtml(postId, count = 0) {
  return `
    <button type="button" class="action-btn" data-act="toggle-comments">
      <span class="action-ico">💬</span> ${Number(count) || 0}
    </button>
  `;
}

/** 点赞/收藏后局部更新按钮，避免整页重绘闪烁 */
function applyReactBtn(btn, { on, onIcon, offIcon, count }) {
  if (!btn) return;
  const n = Math.max(0, Number(count) || 0);
  btn.classList.toggle("is-on", !!on);
  btn.innerHTML = `<span class="action-ico${offIcon === "☆" || onIcon === "⭐" ? " star" : ""}">${
    on ? onIcon : offIcon
  }</span> ${n}`;
  btn.dataset.count = String(n);
  btn.dataset.on = on ? "1" : "0";
}

async function togglePostLike(btn, postId) {
  if (!btn || btn.dataset.busy === "1") return null;
  btn.dataset.busy = "1";
  const wasOn = btn.classList.contains("is-on");
  const cur = Number(btn.dataset.count != null ? btn.dataset.count : (btn.textContent.match(/\d+/) || [0])[0]);
  // 先本地切换，避免整表重载闪烁
  applyReactBtn(btn, {
    on: !wasOn,
    onIcon: "❤️",
    offIcon: "🤍",
    count: wasOn ? Math.max(0, cur - 1) : cur + 1,
  });
  try {
    const data = await api(`/api/posts/${postId}/like`, { method: "POST" });
    const on = Boolean(data?.liked);
    const next = wasOn === on ? cur : on ? cur + 1 : Math.max(0, cur - 1);
    applyReactBtn(btn, { on, onIcon: "❤️", offIcon: "🤍", count: next });
    return data;
  } catch (err) {
    applyReactBtn(btn, { on: wasOn, onIcon: "❤️", offIcon: "🤍", count: cur });
    throw err;
  } finally {
    btn.dataset.busy = "0";
  }
}

async function togglePostFavorite(btn, postId) {
  if (!btn || btn.dataset.busy === "1") return null;
  btn.dataset.busy = "1";
  const wasOn = btn.classList.contains("is-on");
  const cur = Number(btn.dataset.count != null ? btn.dataset.count : (btn.textContent.match(/\d+/) || [0])[0]);
  applyReactBtn(btn, {
    on: !wasOn,
    onIcon: "⭐",
    offIcon: "☆",
    count: wasOn ? Math.max(0, cur - 1) : cur + 1,
  });
  try {
    const data = await api(`/api/posts/${postId}/favorite`, { method: "POST" });
    const on = Boolean(data?.favorited);
    const next = wasOn === on ? cur : on ? cur + 1 : Math.max(0, cur - 1);
    applyReactBtn(btn, { on, onIcon: "⭐", offIcon: "☆", count: next });
    return data;
  } catch (err) {
    applyReactBtn(btn, { on: wasOn, onIcon: "⭐", offIcon: "☆", count: cur });
    throw err;
  } finally {
    btn.dataset.busy = "0";
  }
}

function renderOneComment(c, { nested = false, postAuthorId = null, meId = null } = {}) {
  const isAuthor = Number(c.is_author) === 1;
  const role = isAuthor
    ? `<span class="comment-role comment-role--author">楼主</span>`
    : `<span class="comment-role">用户</span>`;
  const replyHint = c.reply_to_nickname
    ? `<span class="comment-reply-to">回复 <em>@${escapeHtml(c.reply_to_nickname)}</em></span> `
    : "";
  const isPostOwner = meId != null && Number(meId) === Number(postAuthorId);
  const isMine = meId != null && Number(meId) === Number(c.user_id);
  const canDelete = isPostOwner || isMine;
  const delBtn = canDelete
    ? `<button type="button" class="comment-del-btn" data-act="delete-comment" data-cid="${c.id}">删除</button>`
    : "";
  return `
    <div class="comment-item ${isAuthor ? "is-author" : ""} ${nested ? "is-reply" : ""}"
         data-cid="${c.id}" data-uid="${c.user_id}" data-name="${escapeHtml(c.nickname || "用户")}">
      <div class="avatar comment-item__avatar avatar-link" data-act="profile" data-uid="${c.user_id}" title="查看主页" style="cursor:pointer">${
        c.avatar
          ? `<img src="${c.avatar}" alt="">`
          : escapeHtml((c.nickname || "?").slice(0, 1))
      }</div>
      <div class="comment-item__body">
        <div class="comment-item__head">
          <strong class="name-link" data-act="profile" data-uid="${c.user_id}" style="cursor:pointer">${escapeHtml(c.nickname || "用户")} ${role}</strong>
          <span class="muted">${formatTime(c.created_at)}</span>
        </div>
        <p>${replyHint}${escapeHtml(c.content)}</p>
        <div class="comment-item__actions">
          <button type="button" class="comment-reply-btn" data-act="reply-comment"
            data-cid="${c.id}" data-uid="${c.user_id}"
            data-name="${escapeHtml(c.nickname || "用户")}">回复</button>
          ${delBtn}
        </div>
      </div>
    </div>`;
}

/** 一级评论 + 其下回复；楼主可删任意，本人可删自己的 */
function renderCommentList(comments, { postAuthorId } = {}) {
  if (!comments.length) {
    return `<div class="comment-empty">还没有评论，来抢沙发吧</div>`;
  }
  const me = typeof getUser === "function" ? getUser() : null;
  const meId = me?.id ?? null;
  const opts = { postAuthorId, meId };
  const roots = [];
  const children = new Map();
  for (const c of comments) {
    const pid = Number(c.parent_id || 0);
    if (!pid) roots.push(c);
    else {
      if (!children.has(pid)) children.set(pid, []);
      children.get(pid).push(c);
    }
  }
  // 无 parent 字段的旧数据：全部当一级
  if (!roots.length && comments.length) {
    return comments.map((c) => renderOneComment(c, opts)).join("");
  }
  return roots
    .map((c) => {
      const replies = children.get(Number(c.id)) || [];
      const replyHtml = replies.length
        ? `<div class="comment-replies">${replies
            .map((r) => renderOneComment(r, { ...opts, nested: true }))
            .join("")}</div>`
        : "";
      return `${renderOneComment(c, opts)}${replyHtml}`;
    })
    .join("");
}

async function openCommentsPanel(card) {
  const postId = card.dataset.id;
  let panel = card.querySelector(".comment-panel");
  if (!panel) {
    panel = document.createElement("div");
    panel.className = "comment-panel";
    panel.innerHTML = `
      <div class="comment-list"><div class="muted">加载评论中...</div></div>
      <div class="comment-input-row">
        <input class="comment-input" type="text" maxlength="500" placeholder="说点什么..." />
        <button type="button" class="comment-send" data-act="send-comment">发送</button>
      </div>`;
    card.querySelector(".post-card__body")?.appendChild(panel);
  }
  panel.hidden = false;
  const listEl = panel.querySelector(".comment-list");
  try {
    const comments = await api(`/api/posts/${postId}/comments`);
    listEl.innerHTML = renderCommentList(comments, {
      postAuthorId: card.dataset.uid,
    });
    const btn = card.querySelector('[data-act="toggle-comments"]');
    if (btn) btn.innerHTML = `<span class="action-ico">💬</span> ${comments.length}`;
  } catch (e) {
    listEl.innerHTML = `<div class="comment-empty">${escapeHtml(e.message)}</div>`;
  }
}

async function handlePostCommentAction(e, { reload } = {}) {
  const btn = e.target.closest("[data-act]");
  if (!btn) return false;
  const card = btn.closest(".post-card");
  if (!card) return false;
  const act = btn.dataset.act;
  const postId = card.dataset.id;

  // 点评论气泡 → 进入详情页（看图 + 评论，区分楼主/其他用户）
  if (act === "toggle-comments") {
    const from = encodeURIComponent(location.pathname + location.search);
    location.href = `/pages/post-detail.html?id=${postId}&from=${from}`;
    return true;
  }

  if (act === "delete-comment") {
    const cid = Number(btn.dataset.cid || 0);
    if (!cid) return true;
    if (!confirm("确定删除这条评论？")) return true;
    await api(`/api/posts/${postId}/comments/${cid}`, { method: "DELETE" });
    await openCommentsPanel(card);
    if (typeof reload === "function") reload();
    return true;
  }

  if (act === "send-comment") {
    const panel = card.querySelector(".comment-panel");
    const input = panel?.querySelector(".comment-input");
    const content = (input?.value || "").trim();
    if (!content) throw new Error("请输入评论");
    await api(`/api/posts/${postId}/comments`, {
      method: "POST",
      body: { content },
    });
    if (input) input.value = "";
    await openCommentsPanel(card);
    if (typeof reload === "function") reload();
    return true;
  }
  return false;
}
