const fs = require("fs");
const path = require("path");
const mysql = require("mysql2/promise");
const dbCfg = require("./db-config");

async function main() {
  const conn = await mysql.createConnection({
    host: dbCfg.host,
    port: dbCfg.port,
    user: dbCfg.user,
    password: dbCfg.password,
    multipleStatements: true,
    charset: "utf8mb4",
  });

  const schema = fs.readFileSync(path.join(__dirname, "../sql/schema.sql"), "utf8");
  await conn.query(schema);

  await conn.query("USE yijing_clothing");

  const [bannerCount] = await conn.query("SELECT COUNT(*) AS c FROM banners");
  if (bannerCount[0].c === 0) {
    await conn.query(
      `INSERT INTO banners (title, subtitle, image_url, sort) VALUES
      ('今日搭配推荐', '温柔通勤风一键复制', '/assets/banners/banner1.png', 1),
      ('衣橱整理计划', '把基础款穿出新鲜感', '/assets/banners/banner2.png', 2),
      ('形象提升课堂', '专业穿搭教学 | 气质进阶', '/assets/banners/banner3.jpg?v=2', 3)`
    );
  }

  const [ruleCount] = await conn.query("SELECT COUNT(*) AS c FROM style_rules");
  if (ruleCount[0].c === 0) {
    await conn.query(
      `INSERT INTO style_rules (rule_type, rule_key, recommend, avoid, extra) VALUES
      ('body', '直筒形', '喇叭裤,马甲,阔腿裤,背带裤,收腰外套', '印花上衣,肩部装饰,直筒长裙', '可用腰带制造腰线，上松下宽更显比例'),
      ('body', '梨形', 'A字裙,高腰裤,深色下装,修身上衣', '紧身裤,亮色下装,低腰设计', '强调上半身，弱化臀部线条'),
      ('body', '沙漏形', '收腰连衣裙,裹身裙,高腰裤,修身西装', '宽大罩衫,箱型外套', '突出腰线，保持上下比例平衡'),
      ('face', '圆脸', '层次锁骨发,侧分长发,高马尾', '齐刘海,大圆卷', '波浪卷发,侧分长直发'),
      ('face', '鹅蛋脸', '空气刘海,中长直发,微卷中发', '过厚刘海', '空气刘海直发,微卷中长发'),
      ('face', '瓜子脸', '齐肩短发,外翻卷,中分长发', '过短碎发', '中分长直发,外翻短发'),
      ('skin', '白皙', '莫兰迪粉,浅蓝,浅灰,奶茶色', '过亮荧光色', '冷调浅色系'),
      ('skin', '自然红润', '驼色,橄榄绿,砖红,奶油白', '灰暗脏色', '中性大地色系'),
      ('skin', '偏黄', '深蓝,酒红,墨绿,象牙白', '土黄,荧光橙', '冷色或高饱和色系')`
    );
  }

  const [catCount] = await conn.query("SELECT COUNT(*) AS c FROM categories");
  if (catCount[0].c === 0) {
    await conn.query(
      `INSERT INTO categories (name, sort) VALUES
      ('上衣',1),('裤子',2),('裙子',3),('外套',4),('大衣',5),('鞋子',6),('配饰',7),('包包',8)`
    );
  }

  const [userCount] = await conn.query("SELECT COUNT(*) AS c FROM users WHERE account='demo@yijing.com'");
  if (userCount[0].c === 0) {
    await conn.query(
      `INSERT INTO users (nickname, account, password) VALUES ('演示用户', 'demo@yijing.com', '123456')`
    );
  }

  console.log("数据库初始化完成：yijing_clothing");
  await conn.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
