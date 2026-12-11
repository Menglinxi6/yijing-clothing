/**
 * 帖子可见性与审核状态：
 *   visibility   = public | private   （用户/管家自己可以设置公开或仅自己可见）
 *   review_status = normal | taken_down （管理员下架后为 taken_down，仍可被作者看到但不再对外展示）
 *   review_note  = 下架原因（管理员填写，会同步到消息通知）
 */
const mysql = require("mysql2/promise");
const dbCfg = require("./db-config");

async function tryAlter(c, sql) {
  try {
    await c.query(sql);
  } catch (e) {
    if (e.code !== "ER_DUP_FIELDNAME" && e.errno !== 1060) throw e;
  }
}

(async () => {
  const c = await mysql.createConnection({ ...dbCfg });
  await tryAlter(
    c,
    "ALTER TABLE posts ADD COLUMN visibility VARCHAR(16) NOT NULL DEFAULT 'public' AFTER post_type"
  );
  await tryAlter(
    c,
    "ALTER TABLE posts ADD COLUMN review_status VARCHAR(16) NOT NULL DEFAULT 'normal' AFTER visibility"
  );
  await tryAlter(
    c,
    "ALTER TABLE posts ADD COLUMN review_note VARCHAR(255) NOT NULL DEFAULT '' AFTER review_status"
  );
  // 兼容旧数据：确保默认值落到已有行
  await c.query(
    "UPDATE posts SET visibility='public' WHERE visibility IS NULL OR visibility=''"
  );
  await c.query(
    "UPDATE posts SET review_status='normal' WHERE review_status IS NULL OR review_status=''"
  );
  console.log("posts visibility/review_status ready");
  await c.end();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
