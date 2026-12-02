/**
 * 管家发布类型：收纳 / 化妆 / 形象管理
 */
const mysql = require("mysql2/promise");
const dbCfg = require("./db-config");

async function tryAlter(c, sql) {
  try {
    await c.query(sql);
  } catch (e) {
    if (e.code !== "ER_DUP_FIELDNAME" && e.errno !== 1060) throw e;
  }
}

(async () => {
  const c = await mysql.createConnection({ ...dbCfg });
  await tryAlter(
    c,
    "ALTER TABLE posts ADD COLUMN post_type VARCHAR(20) NOT NULL DEFAULT '' AFTER content"
  );
  console.log("post_type ready");
  await c.end();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
