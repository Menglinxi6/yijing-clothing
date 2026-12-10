const fs = require("fs");
const p = "server/index.js";
let s = fs.readFileSync(p, "utf8");
const anchor = `    ok(res, { merchant: merchants[0], works });
  } catch (e) {
    console.error(e);
    fail(res, "获取作品失败");
  }
});

app.get("/api/merchant-categories", async (_req, res) => {`;
const addition = `    ok(res, { merchant: merchants[0], works });
  } catch (e) {
    console.error(e);
    fail(res, "获取作品失败");
  }
});

/** 管家个人主页：资料 + 本人发布的服务/宣传 + 作品 + 评价数 */
app.get("/api/merchants/:id/home", async (req, res) => {
  try {
    const merchantId = Number(req.params.id);
    const [merchants] = await pool.query(
      "SELECT * FROM merchants WHERE id=? AND status=1",
      [merchantId]
    );
    if (!merchants.length) return fail(res, "管家不存在");
    const m = merchants[0];

    let posts = [];
    if (m.user_id) {
      const [rows] = await pool.query(
        \`SELECT id, content, media_url, media_type, post_type, city, address, like_count, comment_count, created_at
         FROM posts
         WHERE user_id=?
         ORDER BY created_at DESC, id DESC
         LIMIT 30\`,
        [m.user_id]
      );
      posts = rows;
    }

    const [works] = await pool.query(
      \`SELECT id, title, description, image_url FROM merchant_works
       WHERE merchant_id=? ORDER BY sort ASC, id ASC LIMIT 12\`,
      [merchantId]
    );

    const [[cnt]] = await pool.query(
      \`SELECT
         (SELECT COUNT(*) FROM orders o WHERE o.merchant_id=? AND o.status='已评价') +
         (SELECT COUNT(*) FROM merchant_reviews r WHERE r.merchant_id=?) AS review_count\`,
      [merchantId, merchantId]
    );

    ok(res, { merchant: m, posts, works, review_count: Number(cnt?.review_count) || 0 });
  } catch (e) {
    console.error(e);
    fail(res, "获取管家主页失败");
  }
});

app.get("/api/merchant-categories", async (_req, res) => {`;
if (!s.includes(anchor)) throw new Error("ANCHOR NOT FOUND");
s = s.replace(anchor, addition);
fs.writeFileSync(p, s);
console.log("HOME_API_ADDED");
