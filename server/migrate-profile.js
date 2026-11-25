const mysql = require("mysql2/promise");
const dbCfg = require("./db-config");

(async () => {
  const c = await mysql.createConnection({ ...dbCfg });

  const alters = [
    "ALTER TABLE users ADD COLUMN signature VARCHAR(120) DEFAULT '这个人很懒，还没有签名' AFTER nickname",
    "ALTER TABLE users ADD COLUMN is_merchant TINYINT NOT NULL DEFAULT 0 AFTER status",
    "ALTER TABLE users ADD COLUMN location VARCHAR(120) DEFAULT '' AFTER avatar",
    "ALTER TABLE user_profiles ADD COLUMN age INT DEFAULT NULL AFTER weight",
    "ALTER TABLE user_profiles ADD COLUMN occupation VARCHAR(20) DEFAULT NULL COMMENT '学生/工作' AFTER age",
  ];

  for (const sql of alters) {
    try {
      await c.query(sql);
      console.log("ok:", sql.slice(0, 50));
    } catch (e) {
      if (e.code === "ER_DUP_FIELDNAME") console.log("skip exists");
      else throw e;
    }
  }

  await c.query(`
    CREATE TABLE IF NOT EXISTS merchants (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT,
      name VARCHAR(80) NOT NULL,
      title VARCHAR(80) DEFAULT '上门管家',
      info VARCHAR(255) NOT NULL,
      image_url VARCHAR(255) NOT NULL,
      phone VARCHAR(30) DEFAULT NULL,
      status TINYINT NOT NULL DEFAULT 1,
      sort INT NOT NULL DEFAULT 0,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  await c.query(`
    CREATE TABLE IF NOT EXISTS orders (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT,
      user_id INT UNSIGNED NOT NULL,
      merchant_id INT UNSIGNED DEFAULT NULL,
      title VARCHAR(120) NOT NULL,
      amount DECIMAL(10,2) DEFAULT 0,
      status VARCHAR(20) NOT NULL DEFAULT '待确认',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_user (user_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  const [cnt] = await c.query("SELECT COUNT(*) AS c FROM merchants");
  if (cnt[0].c === 0) {
    await c.query(
      `INSERT INTO merchants (name, title, info, image_url, sort) VALUES
      ('林婉清', '资深形象管家', '擅长职场通勤与衣橱整理，提供上门搭配与收纳服务', '/assets/merchants/butler1.jpg', 1),
      ('苏沐禾', '衣橱管理顾问', '基础款重塑、季节换季整理，让衣柜更清爽好搭', '/assets/merchants/butler2.jpg', 2),
      ('周予安', '穿搭造型师', '根据身型脸型定制方案，上门试穿指导与采购建议', '/assets/merchants/butler3.png', 3)`
    );
  }

  console.log("profile migrate done");
  await c.end();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
