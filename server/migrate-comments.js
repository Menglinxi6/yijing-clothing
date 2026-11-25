const mysql = require("mysql2/promise");
const dbCfg = require("./db-config");

(async () => {
  const c = await mysql.createConnection({ ...dbCfg });

  await c.query(`
    CREATE TABLE IF NOT EXISTS post_comments (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT,
      post_id INT UNSIGNED NOT NULL,
      user_id INT UNSIGNED NOT NULL,
      content VARCHAR(500) NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_post (post_id),
      KEY idx_user (user_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  console.log("post_comments ready");
  await c.end();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
