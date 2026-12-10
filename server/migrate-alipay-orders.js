/**
 * 支付宝支付单（衣橱解锁等）
 */
const mysql = require("mysql2/promise");
const dbCfg = require("./db-config");

(async () => {
  const c = await mysql.createConnection({ ...dbCfg });
  await c.query(`
    CREATE TABLE IF NOT EXISTS alipay_orders (
      id INT AUTO_INCREMENT PRIMARY KEY,
      out_trade_no VARCHAR(64) NOT NULL UNIQUE,
      user_id INT NOT NULL,
      fee_type VARCHAR(40) NOT NULL DEFAULT 'wardrobe_unlock',
      amount DECIMAL(10,2) NOT NULL,
      status VARCHAR(20) NOT NULL DEFAULT 'pending',
      trade_no VARCHAR(64) NULL,
      raw_notify MEDIUMTEXT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      paid_at DATETIME NULL,
      KEY idx_alipay_user (user_id),
      KEY idx_alipay_status (status)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
  console.log("alipay_orders ready");
  await c.end();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
