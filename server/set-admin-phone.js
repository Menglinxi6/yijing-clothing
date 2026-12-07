/** 把指定手机号设为超级管理员；不存在则创建 */
const mysql = require("mysql2/promise");
const dbCfg = require("./db-config");

const phone = String(process.argv[2] || "17334358674").trim();

(async () => {
  if (!/^1[3-9]\d{9}$/.test(phone)) {
    console.error("手机号格式不正确:", phone);
    process.exit(1);
  }

  const c = await mysql.createConnection({ ...dbCfg });
  const [rows] = await c.query(
    "SELECT id, nickname, account, is_admin, status FROM users WHERE account=?",
    [phone]
  );
  console.log("before:", rows);

  if (!rows.length) {
    const [r] = await c.query(
      "INSERT INTO users (nickname, account, password, is_admin, status) VALUES (?, ?, ?, 1, 1)",
      ["管理员", phone, `sms_admin_${Date.now()}`]
    );
    console.log("created id:", r.insertId);
  } else {
    await c.query("UPDATE users SET is_admin=1, status=1 WHERE account=?", [phone]);
    console.log("updated is_admin=1");
  }

  const [after] = await c.query(
    "SELECT id, nickname, account, is_admin, status FROM users WHERE account=?",
    [phone]
  );
  console.log("after:", after);
  await c.end();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
