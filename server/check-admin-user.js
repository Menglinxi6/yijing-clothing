const mysql = require("mysql2/promise");
(async () => {
  const c = await mysql.createConnection({
    host: "127.0.0.1",
    user: "root",
    password: "root",
    database: "yijing_clothing",
  });
  const [cols] = await c.query("SHOW COLUMNS FROM users");
  console.log(
    "user cols",
    cols.map((x) => x.Field).join(",")
  );
  const [rows] = await c.query(
    `SELECT id, nickname, account, is_merchant, status
     FROM users
     WHERE nickname LIKE ? OR account LIKE ? OR nickname LIKE ? OR account LIKE ?
     ORDER BY id`,
    ["%孟琳茜%", "%孟琳茜%", "%ai%", "%ai%"]
  );
  console.log("matched", rows);
  const [all] = await c.query(
    "SELECT id, nickname, account, is_merchant, status FROM users ORDER BY id"
  );
  console.log("all users", all);
  await c.end();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
