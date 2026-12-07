/**
 * 一次性清掉管家/分享流里的旧帖（点赞、收藏、评论一起清）。
 * 不删用户、衣橱、订单、管家名片。已执行过会跳过。
 */
const mysql = require("mysql2/promise");
const dbCfg = require("./db-config");

const FLAG = "cleared_feed_posts_20261207";

async function safe(c, sql, params = []) {
  try {
    const [r] = await c.query(sql, params);
    return r.affectedRows || 0;
  } catch (e) {
    if (e.code === "ER_NO_SUCH_TABLE" || e.code === "ER_BAD_FIELD_ERROR") {
      console.log("skip", e.code);
      return 0;
    }
    throw e;
  }
}

(async () => {
  const c = await mysql.createConnection({ ...dbCfg });
  try {
    await c.query(`
      CREATE TABLE IF NOT EXISTS app_flags (
        flag VARCHAR(80) NOT NULL PRIMARY KEY,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
    const [done] = await c.query("SELECT flag FROM app_flags WHERE flag=? LIMIT 1", [FLAG]);
    if (done.length) {
      console.log("feed posts already cleared");
      return;
    }
    let n = 0;
    n += await safe(c, "DELETE FROM post_likes");
    n += await safe(c, "DELETE FROM post_favorites");
    n += await safe(c, "DELETE FROM post_comments");
    n += await safe(c, "DELETE FROM comments");
    n += await safe(c, "DELETE FROM posts");
    await c.query("INSERT INTO app_flags (flag) VALUES (?)", [FLAG]);
    console.log("cleared feed posts, rows", n);
  } finally {
    await c.end();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
