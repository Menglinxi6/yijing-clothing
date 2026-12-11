/**
 * 意见反馈表：一条记录 = 一条消息（用户提交或官方回复）
 * 同一 user_id 的多条记录组成一段会话；sender='user' 时 is_read 表示「官方是否已读」，
 * sender='admin' 时 is_read 表示「用户是否已读」。
 * 可重复执行：表已存在则跳过。
 */
const mysql = require("mysql2/promise");
const dbCfg = require("./db-config");

const CREATE_SQL = `
  CREATE TABLE IF NOT EXISTS feedbacks (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    sender VARCHAR(10) NOT NULL DEFAULT 'user',
    content TEXT NOT NULL,
    is_read TINYINT NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_fb_user (user_id, id),
    INDEX idx_fb_unread (user_id, sender, is_read)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
`;

(async () => {
  const c = await mysql.createConnection({ ...dbCfg });
  try {
    await c.query(CREATE_SQL);
    console.log("feedbacks 表已就绪");
  } finally {
    await c.end();
  }
})().catch((e) => {
  console.error("migrate-feedback 失败：", e);
  process.exit(1);
});
