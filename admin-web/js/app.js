(() => {
  const { getAdmin, setAdmin, clearAdmin, api, apiForm, toast, formatTime } = window.AdminAPI;

  let me = getAdmin();
  let perms = Array.isArray(me?.permissions) ? me.permissions : [];
  let tab = "dashboard";
  let cache = { users: [], posts: [], orders: [], merchants: [], banners: [], overview: null };
  let allRoles = [];
  let roleMatrix = {};
  let bannerEditingId = null;

  const TAB_DEFS = [
    {
      id: "dashboard",
      label: "数据概览",
      perm: "admin.overview",
      desc: "用户 / 内容 / 订单 / 管家一览",
    },
    {
      id: "users",
      label: "用户管理",
      perm: "admin.users",
      desc: "停用账号、设置管家身份",
      search: true,
      status: true,
    },
    {
      id: "posts",
      label: "内容管理",
      perm: "admin.posts",
      desc: "审核并删除分享内容",
      search: true,
    },
    {
      id: "orders",
      label: "订单管理",
      perm: "admin.orders",
      desc: "查看订单金额与平台抽取",
      search: true,
    },
    {
      id: "merchants",
      label: "管家管理",
      perm: "admin.merchants",
      desc: "管家上架 / 下架",
      search: true,
      status: true,
    },
    {
      id: "banners",
      label: "首页轮播",
      perm: "admin.banners",
      desc: "管理首页轮播图：上传、排序、上下架",
      status: true,
    },
    {
      id: "roles",
      label: "角色权限",
      perm: "admin.roles",
      desc: "RBAC：用户 → 角色 → 权限",
    },
    {
      id: "feedback",
      label: "意见反馈",
      perm: "admin.feedbacks",
      desc: "查看各用户提交的意见反馈并回复",
    },
    {
      id: "geo",
      label: "位置配置",
      perm: "admin.geo",
      desc: "前台可选省市区白名单",
    },
  ];

  const panel = document.getElementById("panel");
  const toolbar = document.getElementById("toolbar");
  const searchInput = document.getElementById("search");
  const statusFilter = document.getElementById("filter-status");

  function can(code) {
    if (Number(me?.is_admin) === 1) return true;
    return perms.includes(code);
  }

  function escapeHtml(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  async function ensureAdmin() {
    if (!me?.id) {
      location.replace("./index.html");
      return false;
    }
    try {
      const data = await api("/api/me");
      me = { ...me, ...data };
      perms = Array.isArray(data.permissions) ? data.permissions : [];
      const adminPerms = perms.filter((p) => String(p).startsWith("admin."));
      if (!Number(data.is_admin) && !adminPerms.length) {
        clearAdmin();
        toast("无管理员权限");
        setTimeout(() => (location.href = "./index.html"), 500);
        return false;
      }
      setAdmin(me);
      document.getElementById("admin-name").textContent = me.nickname || "管理员";
      document.getElementById("admin-phone").textContent = me.account || "";
      return true;
    } catch (_) {
      clearAdmin();
      location.replace("./index.html");
      return false;
    }
  }

  function readTabFromHash() {
    const raw = String(location.hash || "").replace(/^#/, "");
    const value = raw.startsWith("tab=") ? new URLSearchParams(raw).get("tab") : raw;
    return String(value || "").trim();
  }

  function writeTabToHash(next, replace = true) {
    const target = `#tab=${encodeURIComponent(next)}`;
    if (location.hash === target) return;
    const url = `${location.pathname}${location.search}${target}`;
    if (replace) history.replaceState(null, "", url);
    else history.pushState(null, "", url);
  }

  function buildNav() {
    const nav = document.getElementById("nav");
    const visible = TAB_DEFS.filter((t) => can(t.perm));
    if (!visible.length) {
      nav.innerHTML = `<div class="empty" style="color:#ccc">无可管理菜单</div>`;
      panel.innerHTML = `<div class="empty">当前角色无可管理菜单</div>`;
      return;
    }
    if (!visible.some((t) => t.id === tab)) tab = visible[0].id;
    writeTabToHash(tab);
    nav.innerHTML = visible
      .map(
        (t) => `<button type="button" class="nav-btn${t.id === tab ? " is-active" : ""}" data-tab="${
          t.id
        }">${t.label}${
          t.id === "feedback" ? `<span class="nav-badge" id="fb-nav-badge" hidden></span>` : ""
        }</button>`
      )
      .join("");
    document.getElementById("stats").hidden = !can("admin.overview");
    setPageMeta(TAB_DEFS.find((t) => t.id === tab));
  }

  function setPageMeta(def) {
    document.getElementById("page-title").textContent = def?.label || "管理后台";
    document.getElementById("page-desc").textContent = def?.desc || "";
    document.getElementById("link-app").hidden = def?.id !== "dashboard";
    const showSearch = Boolean(def?.search);
    const showStatus = Boolean(def?.status);
    toolbar.classList.toggle("hidden", !showSearch && !showStatus);
    searchInput.classList.toggle("hidden", !showSearch);
    statusFilter.classList.toggle("hidden", !showStatus);
    if (!showSearch) searchInput.value = "";
    if (!showStatus) statusFilter.value = "";
  }

  async function loadOverview() {
    if (!can("admin.overview")) return;
    try {
      const o = await api("/api/admin/overview");
      cache.overview = o;
      document.getElementById("s-users").textContent = o.users;
      document.getElementById("s-posts").textContent = o.posts;
      document.getElementById("s-orders").textContent = o.orders;
      document.getElementById("s-merchants").textContent = o.merchants;
    } catch (_) {}
  }

  function kw() {
    return searchInput.value.trim().toLowerCase();
  }

  function matchText(row, fields) {
    const q = kw();
    if (!q) return true;
    return fields.some((f) => String(row[f] ?? "").toLowerCase().includes(q));
  }

  function renderDashboard() {
    const o = cache.overview || {};
    const recentUsers = (cache.users || []).slice(0, 6);
    const recentOrders = (cache.orders || []).slice(0, 6);
    const dbHost = o.db_host || "127.0.0.1";
    const dbPort = o.db_port || 3306;
    const dbName = o.db_name || "yijing_clothing";
    return `
      <div class="dash-grid">
        <div class="dash-card">
          <h3>最近注册用户</h3>
          <ul class="dash-list">
            ${
              recentUsers.length
                ? recentUsers
                    .map(
                      (u) => `<li>
                        <span><strong>${escapeHtml(u.nickname || "用户")}</strong>
                          <span class="muted"> · ${escapeHtml(u.account || "")}</span></span>
                        <span class="muted">${formatTime(u.created_at)}</span>
                      </li>`
                    )
                    .join("")
                : `<li><span class="muted">暂无数据</span></li>`
            }
          </ul>
        </div>
        <div class="dash-card">
          <h3>系统概况</h3>
          <ul class="dash-list">
            <li><span>注册用户</span><strong>${o.users ?? "-"}</strong></li>
            <li><span>分享内容</span><strong>${o.posts ?? "-"}</strong></li>
            <li><span>订单总数</span><strong>${o.orders ?? "-"}</strong></li>
            <li><span>上架管家</span><strong>${o.merchants ?? "-"}</strong></li>
            <li><span>当前数据库</span><strong>${escapeHtml(dbName)}</strong></li>
          </ul>
          <details class="db-details">
            <summary>Navicat 连接位置</summary>
            <p class="muted" style="margin:8px 0 0;line-height:1.55">
              前台、后台和注册数据都在下面这个实例里。Navicat 要连这里才能看到用户和管家；本地同名库不是同一份数据。
            </p>
            <div class="db-details__row"><span>主机</span><code>${escapeHtml(dbHost)}</code></div>
            <div class="db-details__row"><span>端口</span><code>${dbPort}</code></div>
            <div class="db-details__row"><span>数据库</span><code>${escapeHtml(dbName)}</code></div>
          </details>
        </div>
        <div class="dash-card" style="grid-column:1/-1">
          <h3>最近订单</h3>
          <ul class="dash-list">
            ${
              recentOrders.length
                ? recentOrders
                    .map(
                      (o) => `<li>
                        <span>#${o.id} ${escapeHtml(o.title || "订单")}
                          <span class="muted"> · ${escapeHtml(o.customer_name || "-")}</span></span>
                        <span>¥${Number(o.order_amount ?? o.amount ?? 0).toFixed(2)}
                          <span class="muted"> · ${escapeHtml(o.status || "")}</span></span>
                      </li>`
                    )
                    .join("")
                : `<li><span class="muted">暂无订单</span></li>`
            }
          </ul>
        </div>
      </div>`;
  }

  function renderUsers(rows) {
    const status = statusFilter.value;
    const list = rows.filter((u) => {
      if (status !== "" && String(u.status) !== status) return false;
      return matchText(u, ["nickname", "account", "location"]);
    });
    if (!list.length) return `<div class="empty">暂无匹配用户</div>`;
    const body = list
      .map((u) => {
        const roleNames = (u.roles || []).map((r) => r.name || r.code).join("、") || "无";
        const identity = Number(u.is_admin)
          ? `<span class="badge badge--admin">超管</span>`
          : Number(u.is_merchant)
            ? `<span class="badge badge--warn">管家</span>`
            : `<span class="badge">用户</span>`;
        const st = Number(u.status)
          ? `<span class="badge badge--ok">正常</span>`
          : `<span class="badge badge--danger">停用</span>`;
        return `<tr>
          <td>#${u.id}<br/><strong>${escapeHtml(u.nickname || "用户")}</strong></td>
          <td>${escapeHtml(u.account || "—")}</td>
          <td>${identity} ${st}</td>
          <td>${escapeHtml(roleNames)}</td>
          <td>${formatTime(u.created_at)}</td>
          <td class="actions">
            ${
              Number(u.is_admin)
                ? `<span class="muted">超管账号</span>`
                : `
              <button class="btn-sm" data-act="toggle-user" data-id="${u.id}" data-status="${
                  Number(u.status) ? 0 : 1
                }">${Number(u.status) ? "停用" : "启用"}</button>
              <button class="btn-sm" data-act="toggle-merchant" data-id="${u.id}" data-merchant="${
                  Number(u.is_merchant) ? 0 : 1
                }">${Number(u.is_merchant) ? "取消管家" : "设为管家"}</button>`
            }
          </td>
        </tr>`;
      })
      .join("");
    return `<div class="table-wrap"><table class="data">
      <thead><tr><th>用户</th><th>手机号</th><th>身份</th><th>RBAC角色</th><th>注册</th><th>操作</th></tr></thead>
      <tbody>${body}</tbody>
    </table></div>`;
  }

  function renderPosts(rows) {
    const list = rows.filter((p) => matchText(p, ["nickname", "account", "content"]));
    if (!list.length) return `<div class="empty">暂无匹配内容</div>`;
    const body = list
      .map((p) => {
        const takenDown = String(p.review_status || "normal") === "taken_down";
        const status = takenDown
          ? `<span class="pill pill--warn">已下架</span>${
              p.review_note ? `<br/><span class="muted">${escapeHtml(p.review_note)}</span>` : ""
            }`
          : String(p.visibility || "public") === "private"
          ? `<span class="pill">仅自己可见</span>`
          : `<span class="pill pill--ok">公开</span>`;
        return `<tr>
        <td>#${p.id}<br/>${escapeHtml(p.nickname || "用户")}</td>
        <td>${escapeHtml(p.account || "—")}</td>
        <td style="max-width:340px">${escapeHtml(p.content || "（无文字）")}</td>
        <td>${formatTime(p.created_at)} · ♥ ${p.like_count || 0}</td>
        <td>${status}</td>
        <td class="actions">
          ${
            takenDown
              ? ""
              : `<button class="btn-sm" data-act="takedown-post" data-id="${p.id}">下架</button>`
          }
          <button class="btn-sm btn-danger" data-act="del-post" data-id="${p.id}">删除</button>
        </td>
      </tr>`;
      })
      .join("");
    return `<div class="table-wrap"><table class="data">
      <thead><tr><th>作者</th><th>手机号</th><th>内容</th><th>时间</th><th>状态</th><th>操作</th></tr></thead>
      <tbody>${body}</tbody>
    </table></div>`;
  }

  function renderOrders(rows) {
    const list = rows.filter((o) =>
      matchText(o, ["title", "customer_name", "customer_account", "merchant_name", "contact_phone", "address"])
    );
    if (!list.length) return `<div class="empty">暂无匹配订单</div>`;
    const body = list
      .map(
        (o) => `<tr>
        <td>#${o.id}<br/><strong>${escapeHtml(o.title || "订单")}</strong></td>
        <td>${escapeHtml(o.customer_name || "-")}<br/><span class="muted">${escapeHtml(
          o.customer_account || ""
        )}</span></td>
        <td>${escapeHtml(o.merchant_name || "-")}</td>
        <td>¥${Number(o.order_amount ?? o.amount ?? 0).toFixed(2)}<br/>
          <span class="muted">抽 ¥${Number(o.platform_fee ?? 0).toFixed(2)} / 实收 ¥${Number(
            o.merchant_received ?? 0
          ).toFixed(2)}</span>
        </td>
        <td>${escapeHtml(o.status)}<br/><span class="muted">${formatTime(o.created_at)}</span></td>
        <td>${escapeHtml([o.contact_name, o.contact_phone].filter(Boolean).join(" · ") || "—")}<br/>
          <span class="muted">${escapeHtml(o.address || "—")}</span>
        </td>
      </tr>`
      )
      .join("");
    return `<div class="table-wrap"><table class="data">
      <thead><tr><th>订单</th><th>客户</th><th>管家</th><th>金额</th><th>状态</th><th>联系/地址</th></tr></thead>
      <tbody>${body}</tbody>
    </table></div>`;
  }

  function renderMerchants(rows) {
    const status = statusFilter.value;
    const list = rows.filter((m) => {
      if (status !== "" && String(m.status) !== status) return false;
      return matchText(m, ["name", "category", "title", "user_nickname", "user_account"]);
    });
    if (!list.length) return `<div class="empty">暂无匹配管家</div>`;
    const body = list
      .map(
        (m) => `<tr>
        <td>#${m.id}<br/><strong>${escapeHtml(m.name)}</strong></td>
        <td>${escapeHtml(m.category || "")} · ${escapeHtml(m.title || "")}</td>
        <td>${escapeHtml(m.user_nickname || "-")} / ${escapeHtml(m.user_account || "-")}</td>
        <td>${
          Number(m.status)
            ? `<span class="badge badge--ok">上架</span>`
            : `<span class="badge badge--danger">下架</span>`
        }</td>
        <td class="actions">
          <button class="btn-sm" data-act="toggle-merchant-status" data-id="${m.id}" data-status="${
            Number(m.status) ? 0 : 1
          }">${Number(m.status) ? "下架" : "上架"}</button>
        </td>
      </tr>`
      )
      .join("");
    return `<div class="table-wrap"><table class="data">
      <thead><tr><th>管家</th><th>类型</th><th>绑定账号</th><th>状态</th><th>操作</th></tr></thead>
      <tbody>${body}</tbody>
    </table></div>`;
  }

  function renderBanners(rows) {
    const editing = bannerEditingId
      ? (rows || []).find((b) => Number(b.id) === Number(bannerEditingId))
      : null;
    const status = statusFilter.value;
    const list = (rows || []).filter((b) => {
      if (status !== "" && String(b.status) !== status) return false;
      return true;
    });
    const formTitle = editing ? `编辑轮播 #${editing.id}` : "新增轮播";
    const form = `
      <div class="dash-card" style="margin-bottom:1rem">
        <h3 style="margin:0 0 10px">${formTitle}</h3>
        <div class="banner-form" id="banner-form">
          <label>标题<input id="b-title" maxlength="100" value="${escapeHtml(
            editing?.title || ""
          )}" placeholder="例如：今日搭配推荐" /></label>
          <label>副标题<input id="b-subtitle" maxlength="150" value="${escapeHtml(
            editing?.subtitle || ""
          )}" placeholder="可选" /></label>
          <label>排序（越小越靠前）<input id="b-sort" type="number" value="${
            editing?.sort ?? list.length + 1
          }" /></label>
          <label>图片地址（可不填，直接上传）<input id="b-url" value="${escapeHtml(
            editing?.image_url || ""
          )}" placeholder="/assets/banners/xxx.png 或 https://..." /></label>
          <label>上传图片<input id="b-file" type="file" accept="image/*" /></label>
          ${
            editing?.image_url
              ? `<div class="muted">当前图：<img src="${escapeHtml(
                  editing.image_url
                )}" alt="" style="height:48px;border-radius:6px;vertical-align:middle;margin-left:6px" /></div>`
              : ""
          }
          <div class="actions" style="margin-top:10px;gap:8px;display:flex;flex-wrap:wrap">
            <button type="button" class="btn-primary" data-act="save-banner">${
              editing ? "保存修改" : "添加轮播"
            }</button>
            ${
              editing
                ? `<button type="button" class="btn-ghost" data-act="cancel-banner-edit">取消编辑</button>`
                : ""
            }
          </div>
        </div>
      </div>`;
    if (!list.length) {
      return `${form}<div class="empty">暂无轮播，先在上方添加</div>`;
    }
    const body = list
      .map(
        (b) => `<tr>
        <td>
          <img src="${escapeHtml(b.image_url)}" alt="" style="width:96px;height:54px;object-fit:cover;border-radius:8px;background:#eee" />
        </td>
        <td>#${b.id}<br/><strong>${escapeHtml(b.title || "")}</strong><br/>
          <span class="muted">${escapeHtml(b.subtitle || "—")}</span></td>
        <td>${Number(b.sort) || 0}</td>
        <td>${
          Number(b.status)
            ? `<span class="badge badge--ok">上架</span>`
            : `<span class="badge badge--danger">下架</span>`
        }</td>
        <td class="actions">
          <button class="btn-sm" data-act="edit-banner" data-id="${b.id}">编辑</button>
          <button class="btn-sm" data-act="toggle-banner-status" data-id="${b.id}" data-status="${
            Number(b.status) ? 0 : 1
          }">${Number(b.status) ? "下架" : "上架"}</button>
          <button class="btn-sm btn-danger" data-act="del-banner" data-id="${b.id}">删除</button>
        </td>
      </tr>`
      )
      .join("");
    return `${form}<div class="table-wrap"><table class="data">
      <thead><tr><th>预览</th><th>标题</th><th>排序</th><th>状态</th><th>操作</th></tr></thead>
      <tbody>${body}</tbody>
    </table></div>`;
  }

  function renderRolesPanel(data) {
    allRoles = data.roles || [];
    roleMatrix = data.matrix || {};
    const permsList = data.permissions || [];
    const users = data.users || [];
    const matrixHead = allRoles
      .map((r) => `<th>${escapeHtml(r.name)}<br/><span class="muted">${escapeHtml(r.code)}</span></th>`)
      .join("");
    const matrixBody = permsList
      .map((p) => {
        const cells = allRoles
          .map((r) => {
            const ok = (roleMatrix[r.code] || []).includes(p.code);
            return `<td>${ok ? "✓" : ""}</td>`;
          })
          .join("");
        return `<tr><td style="text-align:left">${escapeHtml(p.name)}<br/><span class="muted">${escapeHtml(
          p.code
        )}</span></td>${cells}</tr>`;
      })
      .join("");

    const userCards = users
      .slice(0, 100)
      .map((u) => {
        const codes = (u.roles || []).map((r) => r.code);
        const checks = allRoles
          .map(
            (r) => `<label>
            <input type="checkbox" data-role-code="${escapeHtml(r.code)}" ${
              codes.includes(r.code) ? "checked" : ""
            } />
            ${escapeHtml(r.name)}
          </label>`
          )
          .join("");
        return `<tr data-user-roles="${u.id}">
          <td>#${u.id}<br/><strong>${escapeHtml(u.nickname || "用户")}</strong><br/>
            <span class="muted">${escapeHtml(u.account || "")}</span></td>
          <td><div class="role-checks">${checks}</div></td>
          <td class="actions"><button class="btn-sm" data-act="save-roles" data-id="${u.id}">保存角色</button></td>
        </tr>`;
      })
      .join("");

    return `
      <div style="margin-bottom:1rem">
        <strong>权限矩阵（角色 × 权限）</strong>
        <p class="muted">RBAC：用户绑定角色，角色拥有权限；菜单与接口双端校验。</p>
        <div class="table-wrap">
          <table class="admin-matrix">
            <thead><tr><th>权限</th>${matrixHead}</tr></thead>
            <tbody>${matrixBody}</tbody>
          </table>
        </div>
      </div>
      <strong>给用户分配角色</strong>
      <div class="table-wrap" style="margin-top:0.6rem">
        <table class="data">
          <thead><tr><th>用户</th><th>角色</th><th>操作</th></tr></thead>
          <tbody>${userCards || `<tr><td colspan="3"><div class="empty">暂无用户</div></td></tr>`}</tbody>
        </table>
      </div>`;
  }

  function renderGeoPanel(settings) {
    const tree = typeof REGION_TREE !== "undefined" ? REGION_TREE : {};
    const provinces = Object.keys(tree);
    const enabledP = new Set(settings.enabled_provinces || []);
    const enabledC = new Set(settings.enabled_cities || []);
    const provChecks = provinces
      .map(
        (p) => `<label>
        <input type="checkbox" name="prov" value="${escapeHtml(p)}" ${
          !enabledP.size || enabledP.has(p) ? "checked" : ""
        } />
        <span>${escapeHtml(p)}</span>
      </label>`
      )
      .join("");

    let cityChecks = "";
    for (const p of provinces) {
      for (const c of Object.keys(tree[p] || {})) {
        cityChecks += `<label>
          <input type="checkbox" name="city" value="${escapeHtml(c)}" data-prov="${escapeHtml(p)}" ${
            !enabledC.size || enabledC.has(c) ? "checked" : ""
          } />
          <span>${escapeHtml(c)}</span>
        </label>`;
      }
    }

    return `
      <p class="muted">不勾选任何省/市 = 全部开放。勾选后，用户只能在白名单内选择地区。</p>
      <label class="muted">默认服务半径（km）
        <input id="geo-radius" type="number" min="1" max="500" value="${
          settings.default_radius_km || 80
        }" style="width:5rem;margin-left:8px" />
      </label>
      <label style="display:flex;align-items:center;gap:8px;margin:12px 0">
        <input id="geo-force" type="checkbox" ${Number(settings.force_locate) ? "checked" : ""} />
        强制用户先定位再看附近
      </label>
      <div><strong>开放省份</strong>
        <div style="margin:8px 0" class="actions">
          <button type="button" class="btn-sm" data-act="geo-prov-all">全选省</button>
          <button type="button" class="btn-sm" data-act="geo-prov-none">清空省</button>
        </div>
        <div class="geo-grid" id="geo-prov-box">${provChecks}</div>
      </div>
      <div><strong>开放城市</strong>
        <div style="margin:8px 0" class="actions">
          <button type="button" class="btn-sm" data-act="geo-city-all">全选市</button>
          <button type="button" class="btn-sm" data-act="geo-city-none">清空市</button>
        </div>
        <div class="geo-grid" id="geo-city-box" style="max-height:280px;overflow:auto">${cityChecks}</div>
      </div>
      <button class="btn-primary" data-act="save-geo" style="margin-top:8px">保存位置配置</button>`;
  }

  /* ---------- 意见反馈：按用户的聊天会话 ---------- */
  let fbState = { list: [], selected: null, messages: [] };

  /** 侧边栏「意见反馈」未读角标：不用点进页面也能看到有新反馈 */
  async function refreshFeedbackBadge(rows) {
    const el = document.getElementById("fb-nav-badge");
    if (!el) return;
    try {
      const list = rows || (await api("/api/admin/feedbacks")) || [];
      const total = list.reduce((n, u) => n + (Number(u.unread) || 0), 0);
      el.hidden = total <= 0;
      el.textContent = total > 99 ? "99+" : String(total);
    } catch (_) {
      el.hidden = true;
    }
  }

  function renderFeedbackList() {
    if (!fbState.list.length) {
      return `<div class="empty">还没有用户提交反馈</div>`;
    }
    return `
      <div class="fb-users">
        ${fbState.list
          .map(
            (u) => `
          <div class="fb-user${u.unread ? " is-unread" : ""}" data-act="fb-open" data-id="${u.user_id}">
            <div class="fb-user__name">
              ${escapeHtml(u.nickname || "用户")}
              ${u.unread ? `<span class="fb-badge">${u.unread}</span>` : ""}
            </div>
            <div class="fb-user__account">${escapeHtml(u.account || "")}</div>
            <div class="fb-user__last">
              ${u.last_sender === "admin" ? "我： " : ""}${escapeHtml(u.last_content || "")}
            </div>
            <div class="fb-user__time">${u.last_at ? formatTime(u.last_at) : ""}</div>
          </div>`
          )
          .join("")}
      </div>`;
  }

  function renderFeedbackThread() {
    const u = fbState.selected || {};
    const msgs = fbState.messages || [];
    return `
      <div class="fb-thread">
        <div class="fb-thread__head">
          <button type="button" class="btn-sm" data-act="fb-back">← 返回列表</button>
          <div class="fb-thread__title">
            ${escapeHtml(u.nickname || "用户")}
            <span class="muted">${escapeHtml(u.account || "")}</span>
          </div>
        </div>
        <div class="fb-thread__body" id="fb-body">
          ${
            msgs.length
              ? msgs
                  .map(
                    (m) => `
                <div class="fb-msg ${m.sender === "admin" ? "is-admin" : "is-user"}">
                  <div class="fb-msg__text">${escapeHtml(m.content)}</div>
                  <div class="fb-msg__time">${m.sender === "admin" ? "官方 · " : ""}${formatTime(m.created_at)}</div>
                </div>`
                  )
                  .join("")
              : `<div class="empty">暂无消息</div>`
          }
        </div>
        <div class="fb-thread__reply">
          <textarea id="fb-input" placeholder="回复用户..." maxlength="1000"></textarea>
          <button type="button" class="btn-primary" data-act="fb-send">发送</button>
        </div>
      </div>`;
  }

  function paintFromCache() {
    if (tab === "dashboard") panel.innerHTML = renderDashboard();
    else if (tab === "users") panel.innerHTML = renderUsers(cache.users || []);
    else if (tab === "posts") panel.innerHTML = renderPosts(cache.posts || []);
    else if (tab === "orders") panel.innerHTML = renderOrders(cache.orders || []);
    else if (tab === "merchants") panel.innerHTML = renderMerchants(cache.merchants || []);
    else if (tab === "banners") panel.innerHTML = renderBanners(cache.banners || []);
  }

  async function loadTab() {
    panel.innerHTML = `<div class="empty">加载中…</div>`;
    try {
      if (tab === "dashboard") {
        await Promise.all([
          can("admin.users")
            ? api("/api/admin/users").then((d) => (cache.users = d || []))
            : Promise.resolve(),
          can("admin.orders")
            ? api("/api/admin/orders").then((d) => (cache.orders = d || []))
            : Promise.resolve(),
          loadOverview(),
        ]);
        panel.innerHTML = renderDashboard();
      } else if (tab === "users") {
        cache.users = (await api("/api/admin/users")) || [];
        panel.innerHTML = renderUsers(cache.users);
      } else if (tab === "posts") {
        cache.posts = (await api("/api/admin/posts")) || [];
        panel.innerHTML = renderPosts(cache.posts);
      } else if (tab === "orders") {
        cache.orders = (await api("/api/admin/orders")) || [];
        panel.innerHTML = renderOrders(cache.orders);
      } else if (tab === "merchants") {
        cache.merchants = (await api("/api/admin/merchants")) || [];
        panel.innerHTML = renderMerchants(cache.merchants);
      } else if (tab === "banners") {
        cache.banners = (await api("/api/admin/banners")) || [];
        panel.innerHTML = renderBanners(cache.banners);
      } else if (tab === "feedback") {
        fbState.selected = null;
        fbState.messages = [];
        fbState.list = (await api("/api/admin/feedbacks")) || [];
        panel.innerHTML = renderFeedbackList();
        refreshFeedbackBadge(fbState.list);
      } else if (tab === "roles") {
        panel.innerHTML = renderRolesPanel(await api("/api/admin/roles"));
      } else if (tab === "geo") {
        panel.innerHTML = renderGeoPanel(await api("/api/admin/geo-settings"));
      } else {
        panel.innerHTML = `<div class="empty">未知面板</div>`;
      }
    } catch (e) {
      panel.innerHTML = `<div class="empty">${escapeHtml(e.message)}</div>`;
    }
  }

  function switchTab(next, opts = {}) {
    const def = TAB_DEFS.find((t) => t.id === next);
    if (!def || !can(def.perm)) return;
    tab = next;
    if (!opts.fromHash) writeTabToHash(tab, false);
    document.querySelectorAll(".nav-btn").forEach((el) => {
      el.classList.toggle("is-active", el.dataset.tab === tab);
    });
    setPageMeta(def);
    loadTab();
  }

  document.getElementById("nav").addEventListener("click", (e) => {
    const btn = e.target.closest(".nav-btn");
    if (!btn) return;
    switchTab(btn.dataset.tab);
  });

  window.addEventListener("popstate", () => {
    const next = readTabFromHash();
    const def = TAB_DEFS.find((t) => t.id === next);
    if (!def || !can(def.perm) || next === tab) return;
    switchTab(next, { fromHash: true });
  });

  document.getElementById("logout").addEventListener("click", () => {
    clearAdmin();
    location.href = "./index.html";
  });

  document.getElementById("refresh-btn").addEventListener("click", () => {
    loadOverview();
    loadTab();
  });

  searchInput.addEventListener("input", () => paintFromCache());
  statusFilter.addEventListener("change", () => paintFromCache());

  panel.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-act]");
    if (!btn) return;
    const act = btn.dataset.act;
    const id = Number(btn.dataset.id);
    try {
      if (act === "fb-open") {
        const data = await api(`/api/admin/feedbacks/${id}`);
        fbState.selected = data.user || { id };
        fbState.messages = data.messages || [];
        fbState.list = fbState.list.map((u) =>
          Number(u.user_id) === Number(id) ? { ...u, unread: 0 } : u
        );
        panel.innerHTML = renderFeedbackThread();
        const body = document.getElementById("fb-body");
        if (body) body.scrollTop = body.scrollHeight;
        refreshFeedbackBadge(fbState.list);
        return;
      } else if (act === "fb-back") {
        fbState.selected = null;
        fbState.messages = [];
        panel.innerHTML = renderFeedbackList();
        return;
      } else if (act === "fb-send") {
        const input = document.getElementById("fb-input");
        const content = (input?.value || "").trim();
        if (!content) return toast("请先填写回复内容");
        if (!fbState.selected?.id) return toast("请先选择一个用户");
        btn.disabled = true;
        const oldText = btn.textContent;
        btn.textContent = "发送中…";
        try {
          await api(`/api/admin/feedbacks/${fbState.selected.id}/reply`, {
            method: "POST",
            body: { content },
          });
          const data = await api(`/api/admin/feedbacks/${fbState.selected.id}`);
          fbState.messages = data.messages || [];
          panel.innerHTML = renderFeedbackThread();
          const body = document.getElementById("fb-body");
          if (body) body.scrollTop = body.scrollHeight;
          toast("已回复");
        } finally {
          // 失败时按钮不能一直卡在禁用态
          btn.disabled = false;
          btn.textContent = oldText;
        }
        return;
      }
      if (act === "toggle-user") {
        await api(`/api/admin/users/${id}/status`, {
          method: "POST",
          body: { status: Number(btn.dataset.status) },
        });
        toast("用户状态已更新");
      } else if (act === "toggle-merchant") {
        await api(`/api/admin/users/${id}/role`, {
          method: "POST",
          body: { is_merchant: Number(btn.dataset.merchant) },
        });
        toast("管家身份已更新");
      } else if (act === "takedown-post") {
        const reason = prompt("请输入下架原因（会通知用户）", "内容违反平台规范");
        if (!reason || !reason.trim()) return;
        await api(`/api/admin/posts/${id}/takedown`, {
          method: "POST",
          body: { reason: reason.trim() },
        });
        toast("已下架并通知作者");
      } else if (act === "del-post") {
        const reason = prompt("请输入删除原因（会通知用户）", "内容违反平台规范");
        if (!reason || !reason.trim()) return;
        await api(`/api/admin/posts/${id}/delete`, {
          method: "POST",
          body: { reason: reason.trim() },
        });
        toast("已删除并通知作者");
      } else if (act === "toggle-merchant-status") {
        await api(`/api/admin/merchants/${id}/status`, {
          method: "POST",
          body: { status: Number(btn.dataset.status) },
        });
        toast("管家状态已更新");
      } else if (act === "edit-banner") {
        bannerEditingId = id;
        panel.innerHTML = renderBanners(cache.banners || []);
        return;
      } else if (act === "cancel-banner-edit") {
        bannerEditingId = null;
        panel.innerHTML = renderBanners(cache.banners || []);
        return;
      } else if (act === "save-banner") {
        const title = document.getElementById("b-title")?.value?.trim() || "";
        const subtitle = document.getElementById("b-subtitle")?.value?.trim() || "";
        const sort = document.getElementById("b-sort")?.value ?? "0";
        const image_url = document.getElementById("b-url")?.value?.trim() || "";
        const file = document.getElementById("b-file")?.files?.[0];
        if (!title) {
          toast("请填写标题");
          return;
        }
        if (!file && !image_url && !bannerEditingId) {
          toast("请上传图片或填写图片地址");
          return;
        }
        const fd = new FormData();
        fd.append("title", title);
        fd.append("subtitle", subtitle);
        fd.append("sort", String(sort));
        if (image_url) fd.append("image_url", image_url);
        if (file) fd.append("image", file);
        if (bannerEditingId) {
          await apiForm(`/api/admin/banners/${bannerEditingId}`, fd, "PUT");
          toast("轮播已更新");
          bannerEditingId = null;
        } else {
          fd.append("status", "1");
          await apiForm("/api/admin/banners", fd, "POST");
          toast("轮播已添加");
        }
      } else if (act === "toggle-banner-status") {
        await api(`/api/admin/banners/${id}/status`, {
          method: "POST",
          body: { status: Number(btn.dataset.status) },
        });
        toast("轮播状态已更新");
      } else if (act === "del-banner") {
        if (!confirm("确认删除该轮播？")) return;
        await api(`/api/admin/banners/${id}`, { method: "DELETE" });
        if (Number(bannerEditingId) === id) bannerEditingId = null;
        toast("已删除");
      } else if (act === "save-roles") {
        const row = btn.closest("[data-user-roles]");
        const role_codes = [...row.querySelectorAll("input[data-role-code]:checked")].map(
          (el) => el.dataset.roleCode
        );
        await api(`/api/admin/users/${id}/roles`, {
          method: "POST",
          body: { role_codes },
        });
        toast("角色已保存");
      } else if (act === "geo-prov-all" || act === "geo-prov-none") {
        document
          .querySelectorAll('#geo-prov-box input[name="prov"]')
          .forEach((el) => (el.checked = act === "geo-prov-all"));
        return;
      } else if (act === "geo-city-all" || act === "geo-city-none") {
        document
          .querySelectorAll('#geo-city-box input[name="city"]')
          .forEach((el) => (el.checked = act === "geo-city-all"));
        return;
      } else if (act === "save-geo") {
        const allProv = [...document.querySelectorAll('#geo-prov-box input[name="prov"]')];
        const allCity = [...document.querySelectorAll('#geo-city-box input[name="city"]')];
        const checkedProv = allProv.filter((el) => el.checked).map((el) => el.value);
        const checkedCity = allCity.filter((el) => el.checked).map((el) => el.value);
        const enabled_provinces = checkedProv.length === allProv.length ? [] : checkedProv;
        const enabled_cities = checkedCity.length === allCity.length ? [] : checkedCity;
        await api("/api/admin/geo-settings", {
          method: "PUT",
          body: {
            enabled_provinces,
            enabled_cities,
            default_radius_km: Number(document.getElementById("geo-radius").value) || 80,
            force_locate: document.getElementById("geo-force").checked ? 1 : 0,
          },
        });
        toast("位置配置已保存");
        return;
      } else if (act === "cleanup-ghosts") {
        if (
          !confirm(
            "将只保留 17334358674 超管，删除其他用户、全部管家名片与帖子。确定继续？"
          )
        ) {
          return;
        }
        const r = await api("/api/admin/cleanup-ghosts", {
          method: "POST",
          body: { confirm: "CLEAR" },
        });
        toast(
          `已清理。用户 ${r.users}，管家 ${r.merchants}，帖子 ${r.posts}（库 ${r.db_host}/${r.db_name}）`
        );
      }
      if (!String(act).startsWith("geo-")) {
        await loadOverview();
        await loadTab();
      }
    } catch (err) {
      toast(err.message);
    }
  });

  (async () => {
    if (!(await ensureAdmin())) return;
    const wanted = readTabFromHash();
    if (wanted) tab = wanted;
    buildNav();
    refreshFeedbackBadge();
    await loadOverview();
    await loadTab();
  })().catch((e) => toast(e.message));
})();
