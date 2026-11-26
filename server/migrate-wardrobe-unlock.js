const mysql = require("mysql2/promise");
const dbCfg = require("./db-config");

(async () => {
  const c = await mysql.createConnection({ ...dbCfg });
  try {
    try {
      await c.query(
        "ALTER TABLE users ADD COLUMN wardrobe_unlocked TINYINT NOT NULL DEFAULT 0 AFTER status"
      );
      console.log("added wardrobe_unlocked");
    } catch (e) {
      if (e.code !== "ER_DUP_FIELDNAME") throw e;
      console.log("wardrobe_unlocked exists");
    }
  } finally {
    await c.end();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
