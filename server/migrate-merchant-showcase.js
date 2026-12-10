/**
 * 只创建作品/评价表，不灌任何假数据。
 * 作品与评价由真实管家/真实用户产生。
 */
const mysql = require("mysql2/promise");
const dbCfg = require("./db-config");

(async () => {
  const c = await mysql.createConnection({ ...dbCfg });

  await c.query(`
    CREATE TABLE IF NOT EXISTS merchant_works (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT,
      merchant_id INT UNSIGNED NOT NULL,
      title VARCHAR(120) NOT NULL,
      description VARCHAR(255) DEFAULT '',
      image_url VARCHAR(255) NOT NULL,
      sort INT NOT NULL DEFAULT 0,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_merchant (merchant_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  await c.query(`
    CREATE TABLE IF NOT EXISTS merchant_reviews (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT,
      merchant_id INT UNSIGNED NOT NULL,
      user_name VARCHAR(80) NOT NULL,
      rating TINYINT NOT NULL DEFAULT 5,
      content VARCHAR(500) NOT NULL,
      images TEXT DEFAULT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_merchant (merchant_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  console.log("merchant showcase tables ready (no fake data)");
  await c.end();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
