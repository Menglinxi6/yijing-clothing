const mysql = require("mysql2/promise");
const dbCfg = require("./db-config");

(async () => {
  const c = await mysql.createConnection({ ...dbCfg });
  try {
    try {
      await c.query(
        "ALTER TABLE merchants ADD COLUMN service_radius_km INT NOT NULL DEFAULT 80 AFTER lat"
      );
      console.log("added merchants.service_radius_km");
    } catch (e) {
      if (e.code !== "ER_DUP_FIELDNAME") throw e;
      console.log("merchants.service_radius_km exists");
    }
  } finally {
    await c.end();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
