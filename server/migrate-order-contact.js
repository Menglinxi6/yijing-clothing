const mysql = require("mysql2/promise");
const dbCfg = require("./db-config");

(async () => {
  const c = await mysql.createConnection({ ...dbCfg });

  const alters = [
    "ALTER TABLE orders ADD COLUMN contact_name VARCHAR(50) DEFAULT '' AFTER address",
    "ALTER TABLE orders ADD COLUMN contact_phone VARCHAR(20) DEFAULT '' AFTER contact_name",
  ];

  for (const sql of alters) {
    try {
      await c.query(sql);
      console.log("ok", sql.slice(0, 50));
    } catch (e) {
      if (e.code === "ER_DUP_FIELDNAME") {
        console.log("skip");
      } else {
        throw e;
      }
    }
  }

  console.log("order contact migrate done");
  await c.end();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
