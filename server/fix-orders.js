const mysql = require("mysql2/promise");

(async () => {
  const c = await mysql.createConnection({
    host: "127.0.0.1",
    user: "root",
    password: "root",
    database: "yijing_clothing",
    charset: "utf8mb4",
  });
  await c.query("UPDATE orders SET status=? WHERE status=?", ["待付款", "待确认"]);
  const [rows] = await c.query("SELECT id, status, title FROM orders");
  console.log(rows);
  await c.end();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
