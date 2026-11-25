const mysql = require("mysql2/promise");
const dbCfg = require("./db-config");

(async () => {
  const c = await mysql.createConnection({ ...dbCfg });
  const alters = [
    "ALTER TABLE messages ADD COLUMN msg_type VARCHAR(20) NOT NULL DEFAULT 'text' AFTER content",
    "ALTER TABLE messages ADD COLUMN media_url VARCHAR(255) DEFAULT NULL AFTER msg_type",
  ];
  for (const sql of alters) {
    try {
      await c.query(sql);
      console.log("ok", sql.slice(0, 50));
    } catch (e) {
      if (e.code === "ER_DUP_FIELDNAME") console.log("skip");
      else throw e;
    }
  }
  await c.end();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
