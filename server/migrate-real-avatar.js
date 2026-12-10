/**
 * 把管家头像统一为账号本人头像；没有真实头像就清空，前端显示昵称首字。
 */
const mysql = require("mysql2/promise");
const dbCfg = require("./db-config");

(async () => {
  const c = await mysql.createConnection({ ...dbCfg });
  try {
    const [rows] = await c.query(
      `SELECT m.id, m.image_url, u.avatar
       FROM merchants m
       LEFT JOIN users u ON u.id=m.user_id
       WHERE m.image_url LIKE '/assets/merchants/%'`
    );
    let changed = 0;
    for (const m of rows) {
      const next = m.avatar || "";
      if (next !== m.image_url) {
        await c.query("UPDATE merchants SET image_url=? WHERE id=?", [next, m.id]);
        changed += 1;
      }
    }
    console.log(`real-avatar migrate done, updated ${changed}`);
  } finally {
    await c.end();
  }
})().catch((e) => {
  console.error("real-avatar migrate failed", e.message);
  process.exit(1);
});
