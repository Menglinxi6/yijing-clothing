/**
 * 支持纯文字发帖：media_type 增加 text，media_url 允许空
 */
const mysql = require("mysql2/promise");
const dbCfg = require("./db-config");

(async () => {
  const c = await mysql.createConnection({ ...dbCfg });

  await c.query(
    "ALTER TABLE posts MODIFY COLUMN media_type ENUM('image','video','text') NOT NULL DEFAULT 'text'"
  );
  await c.query(
    "ALTER TABLE posts MODIFY COLUMN media_url VARCHAR(255) NOT NULL DEFAULT ''"
  );

  console.log("posts text-only media ready");
  await c.end();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
