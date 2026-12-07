const mysql = require("mysql2/promise");
const dbCfg = require("./db-config");

(async () => {
  const c = await mysql.createConnection({ ...dbCfg });

  try {
    await c.query(
      "ALTER TABLE users ADD COLUMN is_admin TINYINT NOT NULL DEFAULT 0 AFTER is_merchant"
    );
    console.log("added is_admin");
  } catch (e) {
    if (e.code !== "ER_DUP_FIELDNAME") throw e;
    console.log("is_admin exists");
  }

  // 旧超管昵称兼容
  await c.query("UPDATE users SET is_admin=1, status=1 WHERE account=? OR nickname=?", [
    "ai",
    "孟琳茜",
  ]);

  // 指定手机号设为超级管理员（不存在则创建）
  const phone = "17334358674";
  const [exist] = await c.query("SELECT id FROM users WHERE account=? LIMIT 1", [phone]);
  if (!exist.length) {
    await c.query(
      "INSERT INTO users (nickname, account, password, is_admin, status) VALUES (?, ?, ?, 1, 1)",
      ["管理员", phone, `sms_admin_${Date.now()}`]
    );
    console.log("created admin phone", phone);
  } else {
    await c.query("UPDATE users SET is_admin=1, status=1 WHERE account=?", [phone]);
    console.log("set admin phone", phone);
  }

  const [rows] = await c.query(
    "SELECT id, nickname, account, is_admin FROM users WHERE is_admin=1"
  );
  console.log("admins", rows);
  await c.end();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
