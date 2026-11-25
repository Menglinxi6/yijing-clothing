const mysql = require("mysql2/promise");
const dbCfg = require("./db-config");

(async () => {
  const c = await mysql.createConnection({ ...dbCfg });

  const alters = [
    "ALTER TABLE orders ADD COLUMN rating TINYINT DEFAULT NULL AFTER status",
    "ALTER TABLE orders ADD COLUMN review_content VARCHAR(500) DEFAULT NULL AFTER rating",
    "ALTER TABLE orders ADD COLUMN review_images TEXT DEFAULT NULL AFTER review_content",
    "ALTER TABLE orders ADD COLUMN reviewed_at DATETIME DEFAULT NULL AFTER review_images",
  ];
  for (const sql of alters) {
    try {
      await c.query(sql);
      console.log("ok", sql.slice(0, 45));
    } catch (e) {
      if (e.code !== "ER_DUP_FIELDNAME") throw e;
      console.log("skip");
    }
  }
  console.log("review migrate done");
  await c.end();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
