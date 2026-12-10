/**
 * 清理演示假数据（可重复执行）：
 * 1. 删除「绑定用户不是真实手机号」的管家（含其作品/评价/假用户账号）
 * 2. 其余管家头像以本人账号头像为准，无头像清空（前端显示昵称首字）
 */
const mysql = require("mysql2/promise");
const dbCfg = require("./db-config");
const PHONE_RE = /^1[3-9]\d{9}$/;

(async () => {
  const c = await mysql.createConnection({ ...dbCfg });
  try {
    const [fake] = await c.query(
      `SELECT m.id, m.user_id, u.account
       FROM merchants m
       LEFT JOIN users u ON u.id=m.user_id
       WHERE m.user_id IS NULL OR u.id IS NULL OR u.status<>1
          OR u.account IS NULL OR NOT (u.account REGEXP '^1[3-9][0-9]{9}$')`
    );
    const ids = fake.map((r) => r.id);
    const fakeUids = fake.map((r) => r.user_id).filter(Boolean);
    if (ids.length) {
      const ph = ids.map(() => "?").join(",");
      await c.query(`DELETE FROM merchant_works WHERE merchant_id IN (${ph})`, ids);
      await c.query(`DELETE FROM merchant_reviews WHERE merchant_id IN (${ph})`, ids);
      await c.query(`DELETE FROM merchants WHERE id IN (${ph})`, ids);
      console.log("deleted fake merchants", ids.length);
    }
    if (fakeUids.length) {
      const uph = fakeUids.map(() => "?").join(",");
      const safeDel = async (sql) => {
        try {
          await c.query(sql, fakeUids);
        } catch (e) {
          if (e.code !== "ER_NO_SUCH_TABLE" && e.code !== "ER_BAD_FIELD_ERROR") throw e;
        }
      };
      await safeDel(`DELETE FROM user_roles WHERE user_id IN (${uph})`);
      await safeDel(`DELETE FROM conversation_hides WHERE user_id IN (${uph})`);
      await safeDel(`DELETE FROM notifications WHERE user_id IN (${uph})`);
      await safeDel(`DELETE FROM ai_chat_sessions WHERE user_id IN (${uph})`);
      await safeDel(`DELETE FROM user_addresses WHERE user_id IN (${uph})`);
      await safeDel(`DELETE FROM user_profiles WHERE user_id IN (${uph})`);
      await safeDel(`DELETE FROM users WHERE id IN (${uph})`);
      console.log("deleted fake merchant users", fakeUids.length);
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
