/**
 * 把非手机号账号迁成手机号，方便前台/管理端手机号登录。
 * 默认：演示用户 → 13800000000；已有超管若不是手机号 → 13900000001 起依次分配
 */
const mysql = require("mysql2/promise");
const dbCfg = require("./db-config");

const PHONE_RE = /^1[3-9]\d{9}$/;

(async () => {
  const c = await mysql.createConnection({ ...dbCfg });
  await c.query("USE yijing_clothing").catch(() => {});

  // 旧演示邮箱 → 手机号
  await c.query("UPDATE users SET account='13800000000' WHERE account='demo@yijing.com'");

  const [admins] = await c.query(
    "SELECT id, nickname, account, is_admin FROM users WHERE is_admin=1 ORDER BY id"
  );
  let n = 1;
  for (const u of admins) {
    if (PHONE_RE.test(String(u.account || ""))) continue;
    let phone = `1390000000${n}`;
    phone = phone.slice(0, 11);
    // 冲突则往后找
    while (true) {
      const [hit] = await c.query("SELECT id FROM users WHERE account=? AND id<>?", [
        phone,
        u.id,
      ]);
      if (!hit.length) break;
      n += 1;
      phone = `139${String(n).padStart(8, "0")}`;
    }
    await c.query("UPDATE users SET account=? WHERE id=?", [phone, u.id]);
    console.log(`admin #${u.id} ${u.nickname}: ${u.account} → ${phone}`);
    n += 1;
  }

  const [rows] = await c.query(
    "SELECT id, nickname, account, is_admin, is_merchant FROM users WHERE is_admin=1 OR account LIKE '138%' OR account LIKE '139%' ORDER BY id"
  );
  console.log("phone accounts:", rows);
  await c.end();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
