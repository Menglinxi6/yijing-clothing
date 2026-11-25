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

  const [merchants] = await c.query(
    "SELECT id, name, category, image_url FROM merchants WHERE status=1"
  );

  const workTemplates = {
    资深形象: [
      ["通勤胶囊衣橱", "职场五件套搭配示范"],
      ["色彩季型重塑", "根据肤色调整主色与辅色"],
      ["面试形象方案", "干练不失亲和力的造型"],
    ],
    衣橱管理: [
      ["换季断舍离", "按穿着频率重新分区收纳"],
      ["基础款组合表", "一件多搭清单整理"],
      ["衣柜动线改造", "出门拿取更高效"],
    ],
    妆造管理: [
      ["日常淡妆教程", "通勤妆容步骤拆解"],
      ["场合妆造对比", "日间/晚宴两套方案"],
      ["发型与妆容联动", "脸型匹配发型建议"],
    ],
  };

  const reviewPool = [
    { user_name: "小美", rating: 5, content: "上门很准时，搭配建议很实用，衣橱一下子清爽很多。" },
    { user_name: "阿宁", rating: 5, content: "沟通耐心，按身型给方案，试穿效果超出预期。" },
    { user_name: "演示用户", rating: 4, content: "专业度不错，整理收纳思路清晰，值得再约。" },
    { user_name: "晚晚", rating: 5, content: "妆造自然不假白，拍照也好看，会回购。" },
    { user_name: "阿哲", rating: 4, content: "服务态度好，细节到位，价格沟通也透明。" },
    { user_name: "米米", rating: 5, content: "帮我搭出通勤周穿搭表，每天出门不纠结了。" },
  ];

  for (const m of merchants) {
    const [wcnt] = await c.query(
      "SELECT COUNT(*) AS c FROM merchant_works WHERE merchant_id=?",
      [m.id]
    );
    if (!wcnt[0].c) {
      const templates = workTemplates[m.category] || workTemplates["衣橱管理"];
      for (let i = 0; i < templates.length; i++) {
        const [title, description] = templates[i];
        await c.query(
          `INSERT INTO merchant_works (merchant_id, title, description, image_url, sort)
           VALUES (?, ?, ?, ?, ?)`,
          [m.id, title, description, m.image_url, i + 1]
        );
      }
      console.log("works seeded", m.name);
    }

    const [rcnt] = await c.query(
      "SELECT COUNT(*) AS c FROM merchant_reviews WHERE merchant_id=?",
      [m.id]
    );
    if (!rcnt[0].c) {
      const picks = reviewPool
        .slice()
        .sort(() => Math.random() - 0.5)
        .slice(0, 3 + (m.id % 2));
      for (const r of picks) {
        await c.query(
          `INSERT INTO merchant_reviews (merchant_id, user_name, rating, content, images)
           VALUES (?, ?, ?, ?, ?)`,
          [
            m.id,
            r.user_name,
            r.rating,
            r.content,
            JSON.stringify([m.image_url]),
          ]
        );
      }
      console.log("reviews seeded", m.name);
    }
  }

  console.log("merchant showcase migrate done");
  await c.end();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
