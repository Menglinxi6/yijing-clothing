/**
 * 帖子互动：评论回复字段 + 点赞/评论通知表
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
    "ALTER TABLE post_comments ADD COLUMN parent_id INT UNSIGNED NULL AFTER user_id"
  );
  await tryAlter(
    c,
    "ALTER TABLE post_comments ADD COLUMN reply_to_user_id INT UNSIGNED NULL AFTER parent_id"
  );

  await c.query(`
    CREATE TABLE IF NOT EXISTS notifications (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT,
      user_id INT UNSIGNED NOT NULL COMMENT '接收人',
      actor_id INT UNSIGNED NOT NULL COMMENT '操作人',
      type VARCHAR(20) NOT NULL COMMENT 'like/favorite/comment/reply',
      post_id INT UNSIGNED NULL,
      comment_id INT UNSIGNED NULL,
      content VARCHAR(500) NOT NULL DEFAULT '',
      is_read TINYINT NOT NULL DEFAULT 0,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_user_time (user_id, id),
      KEY idx_user_read (user_id, is_read)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  console.log("post interact (reply + notifications) ready");
  await c.end();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
