const mysql = require("mysql2/promise");
const dbCfg = require("./db-config");

(async () => {
  const c = await mysql.createConnection({ ...dbCfg });
  try {
    await c.query(
      "ALTER TABLE messages ADD COLUMN is_read TINYINT NOT NULL DEFAULT 0 AFTER content"
    );
    console.log("added is_read");
  } catch (e) {
    if (e.code !== "ER_DUP_FIELDNAME") throw e;
    console.log("is_read exists");
  }
  const [users] = await c.query(
    "SELECT id, nickname, account, is_merchant FROM users WHERE nickname=?",
    ["小小"]
  );
  console.log(users);
  await c.end();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
