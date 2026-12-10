/**
 * 清理演示假数据：删除没有真实用户身份的管家、其作品与展示评价。
 * 只保留 user_id 指向真实 users 记录的管家，头像以本人账号头像为准。
 * 可重复执行。
 */
const mysql = require("mysql2/promise");
const dbCfg = require("./db-config");

(async () => {
  const c = await mysql.createConnection({ ...dbCfg });
  try {
    const [fake] = await c.query(
      `SELECT m.id FROM merchants m
       LEFT JOIN users u ON u.id = m.user_id
       WHERE m.user_id IS NULL OR u.id IS NULL OR u.status <> 1`
    );
    const ids = fake.map((r) => r.id);
    if (ids.length) {
      const ph = ids.map(() => "?").join(",");
      await c.query(`DELETE FROM merchant_works WHERE merchant_id IN (${ph})`, ids);
      await c.query(`DELETE FROM merchant_reviews WHERE merchant_id IN (${ph})`, ids);
      await c.query(`DELETE FROM merchants WHERE id IN (${ph})`, ids);
      console.log("deleted fake merchants", ids.length);
    } else {
      console.log("no fake merchants");
    }

    await c.query(
      `UPDATE merchants m
       LEFT JOIN users u ON u.id=m.user_id
       SET m.image_url = COALESCE(NULLIF(u.avatar,''), '')
       WHERE u.id IS NOT NULL`
    );
    console.log("synced real avatars");
  } finally {
    await c.end();
  }
})().catch((e) => {
  console.error("clean fake merchants failed", e.message);
  process.exit(1);
});
