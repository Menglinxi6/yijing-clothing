const mysql = require("mysql2/promise");
const dbCfg = require("./db-config");

(async () => {
  const c = await mysql.createConnection({ ...dbCfg });

  try {
    await c.query(
      "ALTER TABLE merchants ADD COLUMN category VARCHAR(40) NOT NULL DEFAULT '衣橱管理' AFTER title"
    );
  } catch (e) {
    if (e.code !== "ER_DUP_FIELDNAME") throw e;
  }

  // 更新已有数据分类（仅穿搭相关）
  await c.query("UPDATE merchants SET category='资深形象', title='资深形象管家' WHERE name='林婉清'");
  await c.query("UPDATE merchants SET category='衣橱管理', title='衣橱管理顾问' WHERE name='苏沐禾'");
  await c.query("UPDATE merchants SET category='资深形象', title='形象造型师' WHERE name='周予安'");
  await c.query("UPDATE merchants SET category='资深形象' WHERE category IN ('妆造管理','化妆')");

  // 补充形象 / 衣橱商家（若没有）
  const extras = [
    {
      name: "顾清颜",
      title: "资深形象顾问",
      category: "资深形象",
      info: "擅长通勤穿搭与场合造型，上门搭配建议一站式服务",
      image_url: "/assets/merchants/butler1.jpg",
      sort: 4,
      account: "merchant_image2@yijing.com",
    },
    {
      name: "沈知夏",
      title: "资深形象顾问",
      category: "资深形象",
      info: "个人形象诊断、色彩季型分析，定制长期形象提升方案",
      image_url: "/assets/merchants/butler3.png",
      sort: 5,
      account: "merchant_image1@yijing.com",
    },
    {
      name: "叶晚晴",
      title: "衣橱收纳师",
      category: "衣橱管理",
      info: "断舍离指导、换季收纳与衣橱动线规划，让衣柜更好用",
      image_url: "/assets/merchants/butler2.jpg",
      sort: 6,
      account: "merchant_closet1@yijing.com",
    },
  ];

  for (const item of extras) {
    const [exist] = await c.query("SELECT id FROM merchants WHERE name=?", [item.name]);
    if (exist.length) continue;

    let userId;
    const [u] = await c.query("SELECT id FROM users WHERE account=?", [item.account]);
    if (u.length) {
      userId = u[0].id;
    } else {
      const [insUser] = await c.query(
        "INSERT INTO users (nickname, account, password, signature, is_merchant) VALUES (?, ?, '123456', ?, 1)",
        [item.name, item.account, item.title]
      );
      userId = insUser.insertId;
    }

    await c.query(
      `INSERT INTO merchants (user_id, name, title, category, info, image_url, sort, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
      [userId, item.name, item.title, item.category, item.info, item.image_url, item.sort]
    );
  }

  // 确保已有商家都绑定 user_id
  const [all] = await c.query("SELECT * FROM merchants");
  for (const m of all) {
    if (m.user_id) continue;
    const account = `merchant_${m.id}@yijing.com`;
    const [u] = await c.query("SELECT id FROM users WHERE account=?", [account]);
    let userId;
    if (u.length) userId = u[0].id;
    else {
      const [ins] = await c.query(
        "INSERT INTO users (nickname, account, password, signature, is_merchant) VALUES (?, ?, '123456', ?, 1)",
        [m.name, account, m.title || "上门管家"]
      );
      userId = ins.insertId;
    }
    await c.query("UPDATE merchants SET user_id=? WHERE id=?", [userId, m.id]);
  }

  const [rows] = await c.query(
    "SELECT id, name, title, category FROM merchants WHERE status=1 ORDER BY category, sort"
  );
  console.log(rows);
  console.log("merchant category migrate done");
  await c.end();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
