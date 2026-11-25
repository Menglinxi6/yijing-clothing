const mysql = require("mysql2/promise");
const dbCfg = require("./db-config");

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

  const [merchants] = await c.query("SELECT * FROM merchants ORDER BY id");
  for (const m of merchants) {
    const account = `merchant_${m.id}@yijing.com`;
    let userId = m.user_id;
    if (!userId) {
      const [exist] = await c.query("SELECT id FROM users WHERE account=?", [account]);
      if (exist.length) {
        userId = exist[0].id;
      } else {
        const [ins] = await c.query(
          "INSERT INTO users (nickname, account, password, signature, is_merchant) VALUES (?, ?, ?, ?, 1)",
          [m.name, account, "123456", m.title || "上门管家", 1]
        );
        userId = ins.insertId;
      }
      await c.query("UPDATE merchants SET user_id=? WHERE id=?", [userId, m.id]);
    }
  }

  console.log("consult migrate done");
  await c.end();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
