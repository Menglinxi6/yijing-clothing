/**
 * 线上清库（只跑一次）：只留 17334358674 超管。
 * 删除其他用户、无身份管家名片、帖子及相关互动。
 */
const mysql = require("mysql2/promise");
const dbCfg = require("./db-config");

const FLAG = "keep_only_admin_17334358674_v2";
const KEEP_PHONE = "17334358674";

async function del(c, sql, params = []) {
  try {
    const [r] = await c.query(sql, params);
    const n = r.affectedRows || 0;
    if (n) console.log("ok", n, sql.replace(/\s+/g, " ").slice(0, 72));
    return n;
  } catch (e) {
    if (e.code === "ER_NO_SUCH_TABLE" || e.code === "ER_BAD_FIELD_ERROR") {
      console.log("skip", e.code, sql.replace(/\s+/g, " ").slice(0, 60));
      return 0;
    }
    throw e;
  }
}

(async () => {
  const c = await mysql.createConnection({ ...dbCfg, multipleStatements: true });
  console.log("cleanup db", dbCfg.host, dbCfg.database);

  try {
    await c.query(`
      CREATE TABLE IF NOT EXISTS app_flags (
        flag VARCHAR(80) NOT NULL PRIMARY KEY,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
    const [done] = await c.query("SELECT flag FROM app_flags WHERE flag=? LIMIT 1", [FLAG]);
    if (done.length) {
      console.log("already cleaned:", FLAG);
      return;
    }

    let [rows] = await c.query("SELECT id FROM users WHERE account=? LIMIT 1", [KEEP_PHONE]);
    if (!rows.length) {
      const [ins] = await c.query(
        "INSERT INTO users (nickname, account, password, is_admin, is_merchant, status) VALUES (?,?,?,1,0,1)",
        ["管理员", KEEP_PHONE, `sms_admin_${Date.now()}`]
      );
      rows = [{ id: ins.insertId }];
      console.log("created keep user", ins.insertId);
    } else {
      await c.query(
        "UPDATE users SET is_admin=1, is_merchant=0, status=1, nickname='管理员' WHERE account=?",
        [KEEP_PHONE]
      );
    }
    const keepId = rows[0].id;
    console.log("keepId", keepId, KEEP_PHONE);

    await del(
      c,
      `DELETE pl FROM post_likes pl
       LEFT JOIN posts p ON p.id=pl.post_id
       WHERE pl.user_id<>? OR IFNULL(p.user_id,0)<>?`,
      [keepId, keepId]
    );
    await del(
      c,
      `DELETE pf FROM post_favorites pf
       LEFT JOIN posts p ON p.id=pf.post_id
       WHERE pf.user_id<>? OR IFNULL(p.user_id,0)<>?`,
      [keepId, keepId]
    );
    await del(
      c,
      `DELETE pc FROM post_comments pc
       LEFT JOIN posts p ON p.id=pc.post_id
       WHERE pc.user_id<>? OR IFNULL(p.user_id,0)<>?`,
      [keepId, keepId]
    );
    await del(c, "DELETE FROM posts");
    await del(c, "DELETE FROM notifications");

    await del(c, "DELETE FROM ai_chat_messages WHERE user_id<>?", [keepId]);
    await del(c, "DELETE FROM ai_chat_sessions WHERE user_id<>?", [keepId]);

    await del(
      c,
      `DELETE m FROM messages m
       INNER JOIN conversations cv ON cv.id=m.conversation_id
       WHERE cv.user_a<>? OR cv.user_b<>?`,
      [keepId, keepId]
    );
    await del(c, "DELETE FROM conversation_hides WHERE user_id<>?", [keepId]);
    await del(c, "DELETE FROM conversations WHERE user_a<>? OR user_b<>?", [keepId, keepId]);

    await del(c, "DELETE FROM follows WHERE follower_id<>? OR following_id<>?", [keepId, keepId]);
    await del(c, "DELETE FROM user_addresses WHERE user_id<>?", [keepId]);
    await del(c, "DELETE FROM user_profiles WHERE user_id<>?", [keepId]);
    await del(c, "DELETE FROM clothes WHERE user_id<>?", [keepId]);
    await del(c, "DELETE FROM analysis_records WHERE user_id<>?", [keepId]);
    await del(c, "DELETE FROM user_roles WHERE user_id<>?", [keepId]);

    await del(c, "DELETE FROM merchant_reviews");
    await del(c, "DELETE FROM merchant_works");
    await del(c, "DELETE FROM butler_appointments");
    await del(c, "DELETE FROM orders WHERE user_id<>?", [keepId]);
    await del(c, "DELETE FROM platform_fees WHERE user_id<>?", [keepId]);
    await del(c, "DELETE FROM merchants");

    const nUsers = await del(c, "DELETE FROM users WHERE id<>?", [keepId]);
    console.log("deleted other users", nUsers);

    await c.query("INSERT INTO app_flags (flag) VALUES (?)", [FLAG]);

    const [leftUsers] = await c.query(
      "SELECT id, nickname, account, is_admin, is_merchant FROM users"
    );
    const [[mc]] = await c.query("SELECT COUNT(*) AS c FROM merchants");
    const [[pc]] = await c.query("SELECT COUNT(*) AS c FROM posts");
    console.log("remaining users", leftUsers);
    console.log("merchants", mc.c, "posts", pc.c);
  } finally {
    await c.end();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
