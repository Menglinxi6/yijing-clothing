const API_BASE = "";

function getUser() {
  try {
    return JSON.parse(localStorage.getItem("yijing_user") || "null");
  } catch {
    return null;
  }
}

function setUser(user) {
  localStorage.setItem("yijing_user", JSON.stringify(user));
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
  return user;
}

async function api(url, options = {}) {
  const user = getUser();
  const headers = Object.assign({}, options.headers || {});
  if (user?.id) headers["x-user-id"] = String(user.id);
  if (!(options.body instanceof FormData) && options.body && typeof options.body === "object") {
    headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(options.body);
  }
  const res = await fetch(API_BASE + url, { ...options, headers });
  const data = await res.json().catch(() => ({ code: 1, message: "网络错误" }));
  if (data.code === 401) {
    clearUser();
    location.href = "/index.html";
    throw new Error(data.message || "未登录");
  }
  if (data.code !== 0) throw new Error(data.message || "请求失败");
  return data.data;
}

function formatTime(value) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value).slice(0, 16);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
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
    document.addEventListener("DOMContentLoaded", () => bindImageZoom(document));
  } else {
    bindImageZoom(document);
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
      const badgeText = unread > 99 ? "+99" : `+${unread}`;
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
        badge.textContent = count > 99 ? "+99" : `+${count}`;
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

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function commentBlockHtml(postId, count = 0) {
  return `
    <button class="action-btn" data-act="toggle-comments">
      <span class="action-ico">💬</span> ${Number(count) || 0}
    </button>
  `;
}

function renderCommentList(comments) {
  if (!comments.length) {
    return `<div class="comment-empty">还没有评论，来抢沙发吧</div>`;
  }
  return comments
    .map((c) => {
      const isAuthor = Number(c.is_author) === 1;
      const role = isAuthor
        ? `<span class="comment-role comment-role--author">楼主</span>`
        : `<span class="comment-role">用户</span>`;
      return `
      <div class="comment-item ${isAuthor ? "is-author" : ""}">
        <div class="avatar comment-item__avatar">${
          c.avatar
            ? `<img src="${c.avatar}" alt="">`
            : escapeHtml((c.nickname || "?").slice(0, 1))
        }</div>
        <div class="comment-item__body">
          <div class="comment-item__head">
            <strong>${escapeHtml(c.nickname || "用户")} ${role}</strong>
            <span class="muted">${formatTime(c.created_at)}</span>
          </div>
          <p>${escapeHtml(c.content)}</p>
        </div>
      </div>`;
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
    listEl.innerHTML = renderCommentList(comments);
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
