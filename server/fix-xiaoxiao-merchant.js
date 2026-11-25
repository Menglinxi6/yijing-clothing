const mysql = require("mysql2/promise");
(async () => {
  const c = await mysql.createConnection({
    host: "127.0.0.1",
    user: "root",
    password: "root",
    database: "yijing_clothing",
  });
  // 小小(手机号) 若未挂在 merchants 表，不应算商家
  const [rows] = await c.query(
    `SELECT u.id, u.nickname, u.account, u.is_merchant,
            (SELECT COUNT(*) FROM merchants m WHERE m.user_id=u.id AND m.status=1) AS butler_cnt
     FROM users u WHERE u.nickname=?`,
    ["小小"]
  );
  for (const u of rows) {
    if (!u.butler_cnt && u.is_merchant) {
      await c.query("UPDATE users SET is_merchant=0 WHERE id=?", [u.id]);
      console.log("cleared is_merchant for", u.account, u.id);
    } else {
      console.log("keep", u);
    }
  }
  await c.end();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
