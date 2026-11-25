const mysql = require("mysql2/promise");
(async () => {
  const c = await mysql.createConnection({
    host: "127.0.0.1",
    user: "root",
    password: "root",
    database: "yijing_clothing",
  });
  const [users] = await c.query(
    "SELECT id, nickname, account, is_merchant FROM users WHERE nickname LIKE ? OR account IN (?, ?)",
    ["%小小%", "demo", "17334358674"]
  );
  console.log("users", users);
  const [mer] = await c.query("SELECT id, name, user_id, status FROM merchants");
  console.log("merchants", mer);
  const [convs] = await c.query(
    `SELECT c.*, ua.nickname AS a_name, ub.nickname AS b_name
     FROM conversations c
     JOIN users ua ON ua.id=c.user_a
     JOIN users ub ON ub.id=c.user_b
     WHERE ua.nickname LIKE ? OR ub.nickname LIKE ?
     ORDER BY c.id DESC LIMIT 20`,
    ["%小小%", "%小小%"]
  );
  console.log("convs", convs);
  await c.end();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
