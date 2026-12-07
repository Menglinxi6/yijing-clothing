(() => {
  const { getAdmin, setAdmin, clearAdmin, api, toast, formatTime } = window.AdminAPI;

  let me = getAdmin();
  let perms = Array.isArray(me?.permissions) ? me.permissions : [];
  let tab = "users";
  let allRoles = [];
  let roleMatrix = {};

  const TAB_DEFS = [
    { id: "users", label: "用户管理", perm: "admin.users", desc: "停用账号、设置管家身份" },
    { id: "posts", label: "内容管理", perm: "admin.posts", desc: "审核并删除分享内容" },
    { id: "orders", label: "订单管理", perm: "admin.orders", desc: "查看订单与平台抽取" },
    { id: "merchants", label: "管家管理", perm: "admin.merchants", desc: "管家上架 / 下架" },
    { id: "roles", label: "角色权限", perm: "admin.roles", desc: "RBAC：用户 → 角色 → 权限" },
    { id: "geo", label: "位置配置", perm: "admin.geo", desc: "前台可选省市区白名单" },
  ];

  function can(code) {
    if (Number(me?.is_admin) === 1) return true;
    return perms.includes(code);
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
    } catch (e) {
      clearAdmin();
      location.replace("./index.html");
      return false;
    }
  }

  function buildNav() {
    const nav = document.getElementById("nav");
    const visible = TAB_DEFS.filter((t) => can(t.perm));
    if (!visible.length) {
      nav.innerHTML = `<div class="empty" style="color:#ccc">无可管理菜单</div>`;
      document.getElementById("panel").innerHTML = `<div class="empty">当前角色无可管理菜单</div>`;
      return;
    }
    tab = visible[0].id;
    nav.innerHTML = visible
      .map(
        (t, i) =>
          `<button type="button" class="nav-btn${i === 0 ? " is-active" : ""}" data-tab="${t.id}">${
            t.label
          }</button>`
      )
      .join("");
    document.getElementById("stats").hidden = !can("admin.overview");
    setPageMeta(visible[0]);
  }

  function setPageMeta(def) {
    document.getElementById("page-title").textContent = def?.label || "概览";
    document.getElementById("page-desc").textContent = def?.desc || "";
  }

  async function loadOverview() {
    if (!can("admin.overview")) return;
    try {
      const o = await api("/api/admin/overview");
      document.getElementById("s-users").textContent = o.users;
      document.getElementById("s-posts").textContent = o.posts;
      document.getElementById("s-orders").textContent = o.orders;
      document.getElementById("s-merchants").textContent = o.merchants;
    } catch (_) {}
  }

  function renderUsers(rows) {
    if (!rows.length) return `<div class="empty">暂无用户</div>`;
    const body = rows
      .map((u) => {
        const roleNames = (u.roles || []).map((r) => r.name || r.code).join("、") || "无";
        return `<tr>
          <td>#${u.id}<br/><strong>${u.nickname || "用户"}</strong></td>
          <td>${u.account || "—"}</td>
          <td>${Number(u.is_admin) ? "超管" : Number(u.is_merchant) ? "管家" : "用户"} · ${
            Number(u.status) ? "正常" : "停用"
          }</td>
          <td>${roleNames}</td>
          <td>${formatTime(u.created_at)}</td>
          <td class="actions">
            ${
              Number(u.is_admin)
                ? `<span class="muted">超管账号</span>`
                : `
              <button data-act="toggle-user" data-id="${u.id}" data-status="${
                    Number(u.status) ? 0 : 1
                  }">${Number(u.status) ? "停用" : "启用"}</button>
              <button data-act="toggle-merchant" data-id="${u.id}" data-merchant="${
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
    if (!rows.length) return `<div class="empty">暂无内容</div>`;
    const body = rows
      .map(
        (p) => `<tr>
        <td>#${p.id}<br/>${p.nickname || "用户"}</td>
        <td>${p.account || "—"}</td>
        <td style="max-width:320px">${p.content || "（无文字）"}</td>
        <td>${formatTime(p.created_at)} · ♥ ${p.like_count || 0}</td>
        <td class="actions">
          <button class="danger" data-act="del-post" data-id="${p.id}">删除</button>
        </td>
      </tr>`
      )
      .join("");
    return `<div class="table-wrap"><table class="data">
      <thead><tr><th>作者</th><th>手机号</th><th>内容</th><th>时间</th><th>操作</th></tr></thead>
      <tbody>${body}</tbody>
    </table></div>`;
  }

  function renderOrders(rows) {
    if (!rows.length) return `<div class="empty">暂无订单</div>`;
    const body = rows
      .map(
        (o) => `<tr>
        <td>#${o.id}<br/><strong>${o.title || "订单"}</strong></td>
        <td>${o.customer_name || "-"}<br/><span class="muted">${o.customer_account || ""}</span></td>
        <td>${o.merchant_name || "-"}</td>
        <td>¥${Number(o.order_amount ?? o.amount ?? 0).toFixed(2)}<br/>
          <span class="muted">抽 ¥${Number(o.platform_fee ?? 0).toFixed(2)} / 实收 ¥${Number(
          o.merchant_received ?? 0
        ).toFixed(2)}</span>
        </td>
        <td>${o.status}<br/><span class="muted">${formatTime(o.created_at)}</span></td>
        <td>${[o.contact_name, o.contact_phone].filter(Boolean).join(" · ") || "—"}<br/>
          <span class="muted">${o.address || "—"}</span>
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
    if (!rows.length) return `<div class="empty">暂无管家</div>`;
    const body = rows
      .map(
        (m) => `<tr>
        <td>#${m.id}<br/><strong>${m.name}</strong></td>
        <td>${m.category || ""} · ${m.title || ""}</td>
        <td>${m.user_nickname || "-"} / ${m.user_account || "-"}</td>
        <td>${Number(m.status) ? "上架" : "下架"}</td>
        <td class="actions">
          <button data-act="toggle-merchant-status" data-id="${m.id}" data-status="${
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

  function renderRolesPanel(data) {
    allRoles = data.roles || [];
    roleMatrix = data.matrix || {};
    const permsList = data.permissions || [];
    const users = data.users || [];
    const matrixHead = allRoles
      .map((r) => `<th>${r.name}<br/><span class="muted">${r.code}</span></th>`)
      .join("");
    const matrixBody = permsList
      .map((p) => {
        const cells = allRoles
          .map((r) => {
            const ok = (roleMatrix[r.code] || []).includes(p.code);
            return `<td>${ok ? "✓" : ""}</td>`;
          })
          .join("");
        return `<tr><td style="text-align:left">${p.name}<br/><span class="muted">${p.code}</span></td>${cells}</tr>`;
      })
      .join("");

    const userCards = users
      .slice(0, 80)
      .map((u) => {
        const codes = (u.roles || []).map((r) => r.code);
        const checks = allRoles
          .map(
            (r) => `<label>
            <input type="checkbox" data-role-code="${r.code}" ${
              codes.includes(r.code) ? "checked" : ""
            } />
            ${r.name}
          </label>`
          )
          .join("");
        return `<tr data-user-roles="${u.id}">
          <td>#${u.id}<br/><strong>${u.nickname || "用户"}</strong><br/><span class="muted">${
          u.account || ""
        }</span></td>
          <td><div class="role-checks">${checks}</div></td>
          <td class="actions"><button data-act="save-roles" data-id="${u.id}">保存角色</button></td>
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
        <input type="checkbox" name="prov" value="${p}" ${
          !enabledP.size || enabledP.has(p) ? "checked" : ""
        } />
        <span>${p}</span>
      </label>`
      )
      .join("");

    let cityChecks = "";
    for (const p of provinces) {
      for (const c of Object.keys(tree[p] || {})) {
        cityChecks += `<label>
          <input type="checkbox" name="city" value="${c}" data-prov="${p}" ${
          !enabledC.size || enabledC.has(c) ? "checked" : ""
        } />
          <span>${c}</span>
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
        <div style="margin:8px 0">
          <button type="button" data-act="geo-prov-all">全选省</button>
          <button type="button" data-act="geo-prov-none">清空省</button>
        </div>
        <div class="geo-grid" id="geo-prov-box">${provChecks}</div>
      </div>
      <div><strong>开放城市</strong>
        <div style="margin:8px 0">
          <button type="button" data-act="geo-city-all">全选市</button>
          <button type="button" data-act="geo-city-none">清空市</button>
        </div>
        <div class="geo-grid" id="geo-city-box" style="max-height:280px;overflow:auto">${cityChecks}</div>
      </div>
      <button class="btn-primary" data-act="save-geo" style="margin-top:8px">保存位置配置</button>`;
  }

  async function loadTab() {
    const box = document.getElementById("panel");
    box.innerHTML = `<div class="empty">加载中…</div>`;
    try {
      if (tab === "users") box.innerHTML = renderUsers(await api("/api/admin/users"));
      else if (tab === "posts") box.innerHTML = renderPosts(await api("/api/admin/posts"));
      else if (tab === "orders") box.innerHTML = renderOrders(await api("/api/admin/orders"));
      else if (tab === "merchants")
        box.innerHTML = renderMerchants(await api("/api/admin/merchants"));
      else if (tab === "roles") box.innerHTML = renderRolesPanel(await api("/api/admin/roles"));
      else if (tab === "geo")
        box.innerHTML = renderGeoPanel(await api("/api/admin/geo-settings"));
      else box.innerHTML = `<div class="empty">未知面板</div>`;
    } catch (e) {
      box.innerHTML = `<div class="empty">${e.message}</div>`;
    }
  }

  document.getElementById("nav").addEventListener("click", (e) => {
    const btn = e.target.closest(".nav-btn");
    if (!btn) return;
    tab = btn.dataset.tab;
    document.querySelectorAll(".nav-btn").forEach((el) => el.classList.toggle("is-active", el === btn));
    const def = TAB_DEFS.find((t) => t.id === tab);
    setPageMeta(def);
    loadTab();
  });

  document.getElementById("logout").addEventListener("click", () => {
    clearAdmin();
    location.href = "./index.html";
  });

  document.getElementById("panel").addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-act]");
    if (!btn) return;
    const act = btn.dataset.act;
    const id = Number(btn.dataset.id);
    try {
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
      } else if (act === "del-post") {
        if (!confirm("确认删除该内容？")) return;
        await api(`/api/admin/posts/${id}/delete`, { method: "POST" });
        toast("已删除");
      } else if (act === "toggle-merchant-status") {
        await api(`/api/admin/merchants/${id}/status`, {
          method: "POST",
          body: { status: Number(btn.dataset.status) },
        });
        toast("管家状态已更新");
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
      }
      if (!String(act).startsWith("geo-")) {
        loadOverview();
        loadTab();
      }
    } catch (err) {
      toast(err.message);
    }
  });

  (async () => {
    if (!(await ensureAdmin())) return;
    buildNav();
    await loadOverview();
    if (tab) await loadTab();
  })().catch((e) => toast(e.message));
})();
