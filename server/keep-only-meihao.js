const mysql = require("mysql2/promise");

(async () => {
  const c = await mysql.createConnection({
    host: "127.0.0.1",
    user: "root",
    password: "root",
    database: "yijing_clothing",
    charset: "utf8mb4",
  });

  const [keep] = await c.query(
    "SELECT id, name, user_id FROM merchants WHERE name LIKE ? OR name LIKE ?",
    ["%美好%", "%美好服装%"]
  );
  console.log("keep candidates", keep);
  if (!keep.length) {
    console.error("未找到「美好」管家，中止删除");
    await c.end();
    process.exit(1);
  }

  const keepIds = keep.map((m) => m.id);
  const [all] = await c.query("SELECT id, name FROM merchants");
  const remove = all.filter((m) => !keepIds.includes(m.id));
  console.log(
    "will remove",
    remove.map((m) => `${m.id}:${m.name}`)
  );

  if (remove.length) {
    const ids = remove.map((m) => m.id);
    const ph = ids.map(() => "?").join(",");
    // 清理关联展示数据，订单保留但解除无效 merchant 绑定可选：这里直接删展示型数据
    await c.query(`DELETE FROM merchant_works WHERE merchant_id IN (${ph})`, ids);
    await c.query(`DELETE FROM merchant_reviews WHERE merchant_id IN (${ph})`, ids);
    await c.query(`DELETE FROM merchants WHERE id IN (${ph})`, ids);
  }

  const [left] = await c.query("SELECT id, name, title, category, status FROM merchants");
  console.log("remaining merchants", left);
  await c.end();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
