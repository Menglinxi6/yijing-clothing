/**
 * 支付宝支付单（衣橱解锁等）
 */
const mysql = require("mysql2/promise");
const dbCfg = require("./db-config");

(async () => {
  const c = await mysql.createConnection({ ...dbCfg });
  await c.query(`
    CREATE TABLE IF NOT EXISTS alipay_payments (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT,
      user_id INT UNSIGNED NOT NULL,
      out_trade_no VARCHAR(64) NOT NULL,
      trade_no VARCHAR(64) DEFAULT NULL,
      biz_type VARCHAR(32) NOT NULL,
      amount DECIMAL(10,2) NOT NULL,
      status VARCHAR(20) NOT NULL DEFAULT 'pending',
      raw_notify MEDIUMTEXT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      paid_at DATETIME NULL,
      PRIMARY KEY (id),
      UNIQUE KEY uk_out_trade_no (out_trade_no),
      KEY idx_user_biz (user_id, biz_type),
      KEY idx_status (status)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
  console.log("alipay_payments ready");
  await c.end();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
