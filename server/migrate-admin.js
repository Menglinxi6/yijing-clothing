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

  await c.query(
    "UPDATE users SET is_admin=1 WHERE account=? OR nickname=?",
    ["ai", "孟琳茜"]
  );
  const [rows] = await c.query(
    "SELECT id, nickname, account, is_admin FROM users WHERE is_admin=1"
  );
  console.log("admins", rows);
  await c.end();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
