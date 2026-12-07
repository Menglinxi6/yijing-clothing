/**
 * 部署时清理没有真实手机号身份的管家/用户及其发布内容
 */
const mysql = require("mysql2/promise");
const dbCfg = require("./db-config");
const { cleanInvalidIdentity } = require("./clean-invalid-identity");

const FLAG = "cleaned_invalid_butlers_20261207c";

(async () => {
  const c = await mysql.createConnection({ ...dbCfg, multipleStatements: true });
  console.log("db", dbCfg.host, dbCfg.port, dbCfg.database);

  await c.query(`
    CREATE TABLE IF NOT EXISTS app_flags (
      flag VARCHAR(80) NOT NULL PRIMARY KEY,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
  const [done] = await c.query("SELECT flag FROM app_flags WHERE flag=? LIMIT 1", [FLAG]);
  if (done.length) {
    console.log("invalid butlers already cleaned");
    await c.end();
    return;
  }

  const summary = await cleanInvalidIdentity(c);
  console.log("deleted users", JSON.stringify(summary.deletedUsers));
  console.log("deleted merchants", JSON.stringify(summary.deletedMerchants));
  console.log("affectedRows", summary.affectedRows);

  await c.query("INSERT INTO app_flags (flag) VALUES (?)", [FLAG]);

  const [leftUsers] = await c.query(
    "SELECT id, nickname, account, is_merchant FROM users ORDER BY id"
  );
  const [leftMerchants] = await c.query(
    "SELECT id, user_id, name, category FROM merchants ORDER BY id"
  );
  console.log("users left", leftUsers.length, JSON.stringify(leftUsers));
  console.log("merchants left", leftMerchants.length, JSON.stringify(leftMerchants));
  await c.end();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
