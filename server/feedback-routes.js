/**
 * 意见反馈路由：用户提交 / 查看自己的反馈，后台按用户查看并回复。
 * 由 index.js 调用 registerFeedbackRoutes(app, deps) 挂载。
 */
module.exports = function registerFeedbackRoutes(app, deps) {
  const { pool, getUser, requirePerm, ok, fail } = deps;

  /**
   * 兜底建表：迁移脚本没跑成功时，首次访问自动建表，
   * 避免用户看到「反馈功能未初始化」。只会执行一次。
   */
  let tableReady = false;
  async function ensureFeedbacksTable() {
    if (tableReady) return;
    await pool.query(`
      CREATE TABLE IF NOT EXISTS feedbacks (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        sender VARCHAR(10) NOT NULL DEFAULT 'user',
        content TEXT NOT NULL,
        is_read TINYINT NOT NULL DEFAULT 0,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_fb_user (user_id, id),
        INDEX idx_fb_unread (user_id, sender, is_read)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
    tableReady = true;
  }

  /** 用户提交反馈 */
  app.post("/api/feedback", async (req, res) => {
    try {
      await ensureFeedbacksTable();
      const user = await getUser(req);
      if (!user) return fail(res, "请先登录", 401);
      const content = String(req.body?.content || "").trim();
      if (!content) return fail(res, "请填写反馈内容");
      if (content.length > 1000) return fail(res, "内容过长（最多 1000 字）");
      await pool.query(
        "INSERT INTO feedbacks (user_id, sender, content) VALUES (?, 'user', ?)",
        [user.id, content]
      );
      ok(res, null, "反馈已提交，感谢你的建议");
    } catch (e) {
      console.error(e);
      if (e.code === "ER_NO_SUCH_TABLE") return fail(res, "反馈功能未初始化");
      fail(res, "提交反馈失败");
    }
  });

  /** 用户查看自己的反馈会话（含后台回复） */
  app.get("/api/feedback/mine", async (req, res) => {
    try {
      await ensureFeedbacksTable();
      const user = await getUser(req);
      if (!user) return fail(res, "请先登录", 401);
      const [rows] = await pool.query(
        "SELECT id, sender, content, created_at FROM feedbacks WHERE user_id=? ORDER BY id ASC",
        [user.id]
      );
      await pool.query(
        "UPDATE feedbacks SET is_read=1 WHERE user_id=? AND sender='admin' AND is_read=0",
        [user.id]
      );
      ok(res, rows);
    } catch (e) {
      console.error(e);
      if (e.code === "ER_NO_SUCH_TABLE") return ok(res, []);
      fail(res, "获取反馈失败");
    }
  });

  /** 用户：未读官方回复数（用于「我的」角标） */
  app.get("/api/feedback/unread", async (req, res) => {
    try {
      await ensureFeedbacksTable();
      const user = await getUser(req);
      if (!user) return fail(res, "请先登录", 401);
      const [[row]] = await pool.query(
        "SELECT COUNT(*) AS c FROM feedbacks WHERE user_id=? AND sender='admin' AND is_read=0",
        [user.id]
      );
      ok(res, { count: Number(row?.c) || 0 });
    } catch (e) {
      if (e.code === "ER_NO_SUCH_TABLE") return ok(res, { count: 0 });
      console.error(e);
      fail(res, "获取未读失败");
    }
  });

  /** 后台：按用户汇总的反馈会话列表 */
  app.get("/api/admin/feedbacks", async (req, res) => {
    try {
      await ensureFeedbacksTable();
      const user = await getUser(req);
      if (!user) return fail(res, "请先登录", 401);
      if (!(await requirePerm(user, "admin.feedbacks"))) return fail(res, "无权限", 403);

      const [rows] = await pool.query(
        `SELECT f.user_id,
                COALESCE(u.nickname, '用户') AS nickname,
                COALESCE(u.account, '') AS account,
                u.avatar AS avatar,
                COUNT(*) AS total,
                SUM(f.sender='user' AND f.is_read=0) AS unread,
                MAX(f.id) AS last_id
         FROM feedbacks f
         LEFT JOIN users u ON u.id=f.user_id
         GROUP BY f.user_id
         ORDER BY last_id DESC`
      );

      const lastIds = rows.map((r) => r.last_id).filter(Boolean);
      let lastMap = {};
      if (lastIds.length) {
        const ph = lastIds.map(() => "?").join(",");
        const [lastRows] = await pool.query(
          `SELECT id, content, created_at, sender FROM feedbacks WHERE id IN (${ph})`,
          lastIds
        );
        lastMap = Object.fromEntries(lastRows.map((r) => [r.id, r]));
      }

      ok(
        res,
        rows.map((r) => ({
          user_id: r.user_id,
          nickname: r.nickname,
          account: r.account,
          avatar: r.avatar || "",
          total: Number(r.total) || 0,
          unread: Number(r.unread) || 0,
          last_content: lastMap[r.last_id]?.content || "",
          last_at: lastMap[r.last_id]?.created_at || null,
          last_sender: lastMap[r.last_id]?.sender || "user",
        }))
      );
    } catch (e) {
      console.error(e);
      if (e.code === "ER_NO_SUCH_TABLE") return ok(res, []);
      fail(res, "获取反馈失败");
    }
  });

  /** 后台：某用户的完整反馈聊天记录 */
  app.get("/api/admin/feedbacks/:userId", async (req, res) => {
    const uid = Number(req.params.userId);
    try {
      await ensureFeedbacksTable();
      const user = await getUser(req);
      if (!user) return fail(res, "请先登录", 401);
      if (!(await requirePerm(user, "admin.feedbacks"))) return fail(res, "无权限", 403);

      const [rows] = await pool.query(
        "SELECT id, sender, content, created_at FROM feedbacks WHERE user_id=? ORDER BY id ASC",
        [uid]
      );
      await pool.query(
        "UPDATE feedbacks SET is_read=1 WHERE user_id=? AND sender='user' AND is_read=0",
        [uid]
      );
      const [urows] = await pool.query(
        "SELECT id, nickname, account, avatar FROM users WHERE id=? LIMIT 1",
        [uid]
      );
      ok(res, { user: urows[0] || { id: uid }, messages: rows });
    } catch (e) {
      console.error(e);
      if (e.code === "ER_NO_SUCH_TABLE") return ok(res, { user: { id: uid }, messages: [] });
      fail(res, "获取反馈失败");
    }
  });

  /** 后台：回复某用户 */
  app.post("/api/admin/feedbacks/:userId/reply", async (req, res) => {
    try {
      await ensureFeedbacksTable();
      const user = await getUser(req);
      if (!user) return fail(res, "请先登录", 401);
      if (!(await requirePerm(user, "admin.feedbacks"))) return fail(res, "无权限", 403);

      const uid = Number(req.params.userId);
      const content = String(req.body?.content || "").trim();
      if (!content) return fail(res, "请填写回复内容");
      if (content.length > 1000) return fail(res, "内容过长（最多 1000 字）");
      await pool.query(
        "INSERT INTO feedbacks (user_id, sender, content) VALUES (?, 'admin', ?)",
        [uid, content]
      );
      ok(res, null, "已回复");
    } catch (e) {
      console.error(e);
      fail(res, "回复失败");
    }
  });
};
