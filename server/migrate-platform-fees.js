const mysql = require("mysql2/promise");
const dbCfg = require("./db-config");

(async () => {
  const c = await mysql.createConnection({ ...dbCfg });
  try {
    await c.query(`
      CREATE TABLE IF NOT EXISTS platform_fees (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT,
        user_id INT UNSIGNED NOT NULL,
        order_id INT UNSIGNED DEFAULT NULL,
        fee_type VARCHAR(40) NOT NULL,
        amount DECIMAL(10,2) NOT NULL DEFAULT 0,
        remark VARCHAR(255) DEFAULT '',
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        KEY idx_user (user_id),
        KEY idx_order (order_id),
        KEY idx_type (fee_type)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
    console.log("platform_fees ready");
  } finally {
    await c.end();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
