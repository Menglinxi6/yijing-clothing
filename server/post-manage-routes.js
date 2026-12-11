/**
 * 内容治理路由：前台隐私/公开/编辑，后台下架/恢复/删除 + 通知用户。
 * 由 index.js 调用 registerPostManageRoutes(app, deps) 挂载。
 *
 * posts 表新增字段（懒加载补齐）：
 *   visibility  ENUM('public','private') DEFAULT 'public'
 *   is_removed  TINYINT DEFAULT 0       —— 后台下架
 *   removed_reason VARCHAR(255)         —— 下架/删除说明
 *   removed_at  DATETIME NULL
 */
module.exports = function registerPostManageRoutes(app, deps) {
  const { pool, getUser, requirePerm, ok, fail } = deps;

  let colsReady = false;
  async function ensurePostColumns() {
    if (colsReady) return;
    const add = async (ddl) => {
      try {
        await pool.query(ddl);
      } catch (e) {
        if (e.code !== "ER_DUP_FIELDNAME") throw e;
      }
    };
    await add(
      "ALTER TABLE posts ADD COLUMN visibility VARCHAR(12) NOT NULL DEFAULT 'public'"
    );
    await add("ALTER TABLE posts ADD COLUMN is_removed TINYINT NOT NULL DEFAULT 0");
    await add("ALTER TABLE posts ADD COLUMN removed_reason VARCHAR(255) NULL");
    await add("ALTER TABLE posts ADD COLUMN removed_at DATETIME NULL");
    colsReady = true;
  }

  let notifyReady = false;
  async function ensureNotifyTable() {
    if (notifyReady) return;
    await pool.query(`
      CREATE TABLE IF NOT EXISTS notifications (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        type VARCHAR(30) NOT NULL DEFAULT 'system',
        title VARCHAR(120) NOT NULL DEFAULT '',
        content TEXT NULL,
        post_id INT NULL,
        is_read TINYINT NOT NULL DEFAULT 0,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_notify_user (user_id, id),
        INDEX idx_notify_unread (user_id, is_read)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
    notifyReady = true;
  }

  async function notify(userId, { type, title, content, postId }) {
    await ensureNotifyTable();
    await pool.query(
      "INSERT INTO notifications (user_id, type, title, content, post_id) VALUES (?,?,?,?,?)",
      [userId, type || "system", title || "", content || "", postId || null]
    );
  }

  /** 前台：切换公开 / 私有 */
  app.post("/api/posts/:id/visibility", async (req, res) => {
    try {
      await ensurePostColumns();
      const user = await getUser(req);
      if (!user) return fail(res, "请先登录", 401);
      const id = Number(req.params.id);
      const visibility = req.body?.visibility === "private" ? "private" : "public";
      const [rows] = await pool.query(
        "SELECT id, user_id, is_removed FROM posts WHERE id=?",
        [id]
      );
      if (!rows.length) return fail(res, "内容不存在");
      if (Number(rows[0].user_id) !== Number(user.id)) return fail(res, "无权操作", 403);
      if (Number(rows[0].is_removed) === 1)
        return fail(res, "该内容已被平台下架，无法修改");
      await pool.query("UPDATE posts SET visibility=? WHERE id=?", [visibility, id]);
      ok(res, { id, visibility }, visibility === "private" ? "已设为仅自己可见" : "已公开");
    } catch (e) {
      console.error(e);
      fail(res, "操作失败");
    }
  });

  /** 前台：编辑文字内容 */
  app.post("/api/posts/:id/edit", async (req, res) => {
    try {
      await ensurePostColumns();
      const user = await getUser(req);
      if (!user) return fail(res, "请先登录", 401);
      const id = Number(req.params.id);
      const content = String(req.body?.content || "").trim();
      if (!content) return fail(res, "内容不能为空");
      if (content.length > 1000) return fail(res, "内容过长（最多 1000 字）");
      const [rows] = await pool.query(
        "SELECT id, user_id, is_removed FROM posts WHERE id=?",
        [id]
      );
      if (!rows.length) return fail(res, "内容不存在");
      if (Number(rows[0].user_id) !== Number(user.id)) return fail(res, "无权操作", 403);
      if (Number(rows[0].is_removed) === 1)
        return fail(res, "该内容已被平台下架，无法编辑");
      await pool.query("UPDATE posts SET content=? WHERE id=?", [content, id]);
      ok(res, { id, content }, "已保存");
    } catch (e) {
      console.error(e);
      fail(res, "保存失败");
    }
  });

  /** 后台：下架（保留数据，前台作者可见但标注已下架） */
  app.post("/api/admin/posts/:id/takedown", async (req, res) => {
    try {
      await ensurePostColumns();
      const user = await getUser(req);
      if (!user) return fail(res, "请先登录", 401);
      if (!(await requirePerm(user, "admin.posts"))) return fail(res, "无权限", 403);
      const id = Number(req.params.id);
      const reason = String(req.body?.reason || "").trim().slice(0, 200) || "内容不符合社区规范";
      const [rows] = await pool.query("SELECT id, user_id FROM posts WHERE id=?", [id]);
      if (!rows.length) return fail(res, "内容不存在");
      await pool.query(
        "UPDATE posts SET is_removed=1, removed_reason=?, removed_at=NOW() WHERE id=?",
        [reason, id]
      );
      await notify(rows[0].user_id, {
        type: "post_takedown",
        title: "你的内容已被下架",
        content: `你发布的 #${id} 内容因「${reason}」已被平台下架，该内容仅你自己可见，暂时无法继续编辑或重新发布。如有疑问请在意见反馈中联系管理员。`,
        postId: id,
      });
      ok(res, { id }, "已下架并通知作者");
    } catch (e) {
      console.error(e);
      fail(res, "下架失败");
    }
  });

  /** 后台：恢复上架 */
  app.post("/api/admin/posts/:id/restore", async (req, res) => {
    try {
      await ensurePostColumns();
      const user = await getUser(req);
      if (!user) return fail(res, "请先登录", 401);
      if (!(await requirePerm(user, "admin.posts"))) return fail(res, "无权限", 403);
      const id = Number(req.params.id);
      const [rows] = await pool.query("SELECT id, user_id FROM posts WHERE id=?", [id]);
      if (!rows.length) return fail(res, "内容不存在");
      await pool.query(
        "UPDATE posts SET is_removed=0, removed_reason=NULL, removed_at=NULL WHERE id=?",
        [id]
      );
      await notify(rows[0].user_id, {
        type: "post_restore",
        title: "你的内容已恢复",
        content: `你发布的 #${id} 内容已通过复核，恢复正常展示。`,
        postId: id,
      });
      ok(res, { id }, "已恢复并通知作者");
    } catch (e) {
      console.error(e);
      fail(res, "恢复失败");
    }
  });

  /** 后台：彻底删除（数据删除，前端仍在作者通知里留痕） */
  app.post("/api/admin/posts/:id/remove", async (req, res) => {
    try {
      await ensurePostColumns();
      const user = await getUser(req);
      if (!user) return fail(res, "请先登录", 401);
      if (!(await requirePerm(user, "admin.posts"))) return fail(res, "无权限", 403);
      const id = Number(req.params.id);
      const reason = String(req.body?.reason || "").trim().slice(0, 200) || "内容违规";
      const [rows] = await pool.query("SELECT id, user_id FROM posts WHERE id=?", [id]);
      if (!rows.length) return fail(res, "内容不存在");
      const authorId = rows[0].user_id;

      // 关联数据清理（缺表则忽略）
      const safe = async (sql, params) => {
        try {
          await pool.query(sql, params);
        } catch (_) {}
      };
      await safe("DELETE FROM post_comments WHERE post_id=?", [id]);
      await safe("DELETE FROM post_likes WHERE post_id=?", [id]);
      await safe("DELETE FROM post_favorites WHERE post_id=?", [id]);
      await pool.query("DELETE FROM posts WHERE id=?", [id]);

      await notify(authorId, {
        type: "post_deleted",
        title: "你的内容已被删除",
        content: `你发布的 #${id} 内容因「${reason}」已被平台删除，无法恢复。如有疑问请在意见反馈中联系管理员。`,
        postId: id,
      });
      ok(res, { id }, "已删除并通知作者");
    } catch (e) {
      console.error(e);
      fail(res, "删除失败");
    }
  });

  /** 用户：我的通知（含下架/删除告知） */
  app.get("/api/notifications", async (req, res) => {
    try {
      await ensureNotifyTable();
      const user = await getUser(req);
      if (!user) return fail(res, "请先登录", 401);
      const [rows] = await pool.query(
        `SELECT id, type, title, content, post_id, is_read, created_at
         FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 100`,
        [user.id]
      );
      await pool.query("UPDATE notifications SET is_read=1 WHERE user_id=? AND is_read=0", [
        user.id,
      ]);
      ok(res, rows);
    } catch (e) {
      console.error(e);
      fail(res, "获取通知失败");
    }
  });

  /** 用户：未读通知数（角标） */
  app.get("/api/notifications/unread", async (req, res) => {
    try {
      await ensureNotifyTable();
      const user = await getUser(req);
      if (!user) return fail(res, "请先登录", 401);
      const [[row]] = await pool.query(
        "SELECT COUNT(*) AS c FROM notifications WHERE user_id=? AND is_read=0",
        [user.id]
      );
      ok(res, { count: Number(row?.c) || 0 });
    } catch (e) {
      if (e.code === "ER_NO_SUCH_TABLE") return ok(res, { count: 0 });
      fail(res, "获取未读失败");
    }
  });
};