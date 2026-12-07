/**
 * 只保留手机号 17334358674 为超管，删除其他用户及相关数据
 * 用法：node keep-only-admin.js
 * 或：node keep-only-admin.js 17334358674
 */
const mysql = require("mysql2/promise");
const dbCfg = require("./db-config");

const keepPhone = String(process.argv[2] || "17334358674").trim();

async function del(c, sql, params = []) {
  try {
    const [r] = await c.query(sql, params);
    return r.affectedRows || 0;
  } catch (e) {
    if (e.code === "ER_NO_SUCH_TABLE" || e.code === "ER_BAD_FIELD_ERROR") {
      console.log("skip:", sql.slice(0, 60), "…", e.code);
      return 0;
    }
    throw e;
  }
}

(async () => {
  if (!/^1[3-9]\d{9}$/.test(keepPhone)) {
    console.error("手机号不合法", keepPhone);
    process.exit(1);
  }

  const c = await mysql.createConnection({ ...dbCfg, multipleStatements: true });
  console.log("db", dbCfg.host, dbCfg.database);

  let [rows] = await c.query("SELECT id FROM users WHERE account=? LIMIT 1", [keepPhone]);
  if (!rows.length) {
    const [ins] = await c.query(
      "INSERT INTO users (nickname, account, password, is_admin, status) VALUES (?,?,?,1,1)",
      ["管理员", keepPhone, `sms_admin_${Date.now()}`]
    );
    console.log("created keep user", ins.insertId);
  } else {
    await c.query("UPDATE users SET is_admin=1, status=1 WHERE account=?", [keepPhone]);
  }

  const keepId = (
    await c.query("SELECT id FROM users WHERE account=? LIMIT 1", [keepPhone])
  )[0][0].id;
  console.log("keepId", keepId, keepPhone);

  // posts 互动
  await del(
    c,
    `DELETE pl FROM post_likes pl
     LEFT JOIN posts p ON p.id = pl.post_id
     WHERE pl.user_id <> ? OR p.user_id <> ?`,
    [keepId, keepId]
  );
  await del(
    c,
    `DELETE pf FROM post_favorites pf
     LEFT JOIN posts p ON p.id = pf.post_id
     WHERE pf.user_id <> ? OR p.user_id <> ?`,
    [keepId, keepId]
  );
  await del(
    c,
    `DELETE pc FROM post_comments pc
     LEFT JOIN posts p ON p.id = pc.post_id
     WHERE pc.user_id <> ? OR p.user_id <> ?`,
    [keepId, keepId]
  );
  await del(c, "DELETE FROM posts WHERE user_id <> ?", [keepId]);
  await del(c, "DELETE FROM notifications");

  // 聊天
  await del(
    c,
    `DELETE m FROM messages m
     INNER JOIN conversations cv ON cv.id = m.conversation_id
     WHERE cv.user_a <> ? OR cv.user_b <> ? OR m.sender_id <> ?`,
    [keepId, keepId, keepId]
  );
  await del(c, "DELETE FROM conversation_hides WHERE user_id <> ?", [keepId]);
  await del(
    c,
    "DELETE FROM conversations WHERE user_a <> ? OR user_b <> ?",
    [keepId, keepId]
  );

  await del(
    c,
    "DELETE FROM follows WHERE follower_id <> ? OR following_id <> ?",
    [keepId, keepId]
  );
  await del(c, "DELETE FROM user_addresses WHERE user_id <> ?", [keepId]);
  await del(c, "DELETE FROM user_profiles WHERE user_id <> ?", [keepId]);
  await del(c, "DELETE FROM clothes WHERE user_id <> ?", [keepId]);
  await del(c, "DELETE FROM analysis_records WHERE user_id <> ?", [keepId]);
  await del(c, "DELETE FROM user_roles WHERE user_id <> ?", [keepId]);

  // 订单 / 管家
  await del(
    c,
    `DELETE mr FROM merchant_reviews mr
     LEFT JOIN merchants m ON m.id = mr.merchant_id
     WHERE mr.user_id <> ? OR (m.user_id IS NOT NULL AND m.user_id <> ?)`,
    [keepId, keepId]
  );
  await del(
    c,
    `DELETE mw FROM merchant_works mw
     INNER JOIN merchants m ON m.id = mw.merchant_id
     WHERE m.user_id IS NOT NULL AND m.user_id <> ?`,
    [keepId]
  );
  await del(c, "DELETE FROM butler_appointments WHERE user_id <> ?", [keepId]);
  await del(
    c,
    `DELETE o FROM orders o
     LEFT JOIN merchants m ON m.id = o.merchant_id
     WHERE o.user_id <> ? OR (m.user_id IS NOT NULL AND m.user_id <> ?)`,
    [keepId, keepId]
  );
  await del(c, "DELETE FROM platform_fees WHERE order_id NOT IN (SELECT id FROM orders)");

  await del(c, "DELETE FROM merchant_reviews");
  await del(c, "DELETE FROM merchant_works");
  await del(c, "DELETE FROM merchants");

  const n = await del(c, "DELETE FROM users WHERE id <> ?", [keepId]);
  console.log("deleted other users:", n);

  const [left] = await c.query(
    "SELECT id, nickname, account, is_admin, status FROM users"
  );
  console.log("remaining users:", left);
  await c.end();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
