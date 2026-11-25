const mysql = require("mysql2/promise");
const dbCfg = require("./db-config");

(async () => {
  const c = await mysql.createConnection({ ...dbCfg });

  await c.query(`
    CREATE TABLE IF NOT EXISTS follows (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT,
      follower_id INT UNSIGNED NOT NULL,
      following_id INT UNSIGNED NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      UNIQUE KEY uk_follow (follower_id, following_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  await c.query(`
    CREATE TABLE IF NOT EXISTS butler_appointments (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT,
      user_id INT UNSIGNED NOT NULL,
      service_type VARCHAR(50) NOT NULL DEFAULT '隔夜预约上门管家',
      appoint_date DATE DEFAULT NULL,
      remark VARCHAR(255) DEFAULT NULL,
      status VARCHAR(20) NOT NULL DEFAULT '待确认',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_user (user_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  console.log("extra tables ready");
  await c.end();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
