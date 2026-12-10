/**
 * conversations.merchant_id 字段 + 给真实手机号管家绑定 user_id（不造假账号）
 */
const mysql = require("mysql2/promise");
const dbCfg = require("./db-config");
const PHONE_RE = /^1[3-9]\d{9}$/;

(async () => {
  const c = await mysql.createConnection({ ...dbCfg });

  try {
    await c.query("ALTER TABLE merchants ADD COLUMN user_id INT UNSIGNED DEFAULT NULL AFTER id");
  } catch (e) {
    if (e.code !== "ER_DUP_FIELDNAME") throw e;
  }

  try {
    await c.query("ALTER TABLE conversations ADD COLUMN merchant_id INT UNSIGNED DEFAULT NULL AFTER user_b");
  } catch (e) {
    if (e.code !== "ER_DUP_FIELDNAME") throw e;
  }

  // 只把「已有真实手机号用户」的管家绑上 user_id，不再为假管家创建账号
  const [merchants] = await c.query(
    `SELECT m.id, m.name, m.title, u.id AS uid, u.account
     FROM merchants m
     LEFT JOIN users u ON u.id=m.user_id
     WHERE m.user_id IS NULL`
  );
  for (const m of merchants) {
    if (m.uid && PHONE_RE.test(String(m.account || ""))) {
      await c.query("UPDATE merchants SET user_id=? WHERE id=?", [m.uid, m.id]);
    }
  }

  console.log("consult migrate done");
  await c.end();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
