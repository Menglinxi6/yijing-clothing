const mysql = require("mysql2/promise");
const dbCfg = require("./db-config");

(async () => {
  const c = await mysql.createConnection({ ...dbCfg });

  const alters = [
    "ALTER TABLE orders ADD COLUMN address VARCHAR(255) DEFAULT NULL AFTER amount",
    "ALTER TABLE orders ADD COLUMN remark VARCHAR(255) DEFAULT NULL AFTER address",
    "ALTER TABLE orders ADD COLUMN service_date DATE DEFAULT NULL AFTER remark",
    "ALTER TABLE orders ADD COLUMN time_start VARCHAR(10) DEFAULT NULL AFTER service_date",
    "ALTER TABLE orders ADD COLUMN time_end VARCHAR(10) DEFAULT NULL AFTER time_start",
    "ALTER TABLE orders ADD COLUMN lng DECIMAL(10,6) DEFAULT NULL AFTER time_end",
    "ALTER TABLE orders ADD COLUMN lat DECIMAL(10,6) DEFAULT NULL AFTER lng",
  ];

  for (const sql of alters) {
    try {
      await c.query(sql);
      console.log("ok", sql.slice(0, 40));
    } catch (e) {
      if (e.code === "ER_DUP_FIELDNAME") {
        console.log("skip");
      } else {
        throw e;
      }
    }
  }

  console.log("pay migrate done");
  await c.end();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
