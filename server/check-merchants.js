const m = require("mysql2/promise");
(async () => {
  const c = await m.createConnection({
    host: "127.0.0.1",
    user: "root",
    password: "root",
    database: "yijing_clothing",
  });
  const [mer] = await c.query("SELECT id,name,category,image_url FROM merchants WHERE status=1");
  console.log("merchants", mer);
  const [rev] = await c.query(
    "SELECT id,merchant_id,status,rating,review_content FROM orders WHERE status='已评价'"
  );
  console.log("reviews", rev);
  const [users] = await c.query("SELECT id,nickname FROM users LIMIT 8");
  console.log("users", users);
  await c.end();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
