const mysql = require("mysql2/promise");
const dbCfg = require("./db-config");

(async () => {
  const c = await mysql.createConnection({ ...dbCfg });
  await c.query(`
    CREATE TABLE IF NOT EXISTS user_addresses (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT,
      user_id INT UNSIGNED NOT NULL,
      label VARCHAR(40) NOT NULL DEFAULT '家',
      contact_name VARCHAR(50) DEFAULT '',
      phone VARCHAR(20) DEFAULT '',
      address VARCHAR(255) NOT NULL,
      lng DECIMAL(10,6) DEFAULT NULL,
      lat DECIMAL(10,6) DEFAULT NULL,
      is_default TINYINT NOT NULL DEFAULT 0,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_user (user_id),
      KEY idx_user_default (user_id, is_default)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
  console.log("user_addresses ready");

  // 把旧的 users.location 迁成默认地址（仅当该用户还没有任何地址时）
  const [users] = await c.query(
    "SELECT id, nickname, location FROM users WHERE IFNULL(location,'')<>'' "
  );
  for (const u of users) {
    const [cnt] = await c.query(
      "SELECT COUNT(*) AS c FROM user_addresses WHERE user_id=?",
      [u.id]
    );
    if (Number(cnt[0].c) > 0) continue;
    await c.query(
      `INSERT INTO user_addresses (user_id, label, contact_name, address, is_default)
       VALUES (?, '家', ?, ?, 1)`,
      [u.id, u.nickname || "", u.location]
    );
  }
  console.log("migrated legacy locations where needed");
  await c.end();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
