const mysql = require("mysql2/promise");
const dbCfg = require("./db-config");

const WANTED = [
  ["上衣", 1],
  ["裤子", 2],
  ["裙子", 3],
  ["外套", 4],
  ["大衣", 5],
  ["鞋子", 6],
  ["配饰", 7],
  ["包包", 8],
];

(async () => {
  const c = await mysql.createConnection({ ...dbCfg });
  try {
    for (const [name, sort] of WANTED) {
      const [rows] = await c.query("SELECT id FROM categories WHERE name=? LIMIT 1", [name]);
      if (rows.length) {
        await c.query("UPDATE categories SET sort=? WHERE id=?", [sort, rows[0].id]);
      } else {
        await c.query("INSERT INTO categories (name, sort) VALUES (?, ?)", [name, sort]);
        console.log("added category", name);
      }
    }
    console.log("clothes categories ready");
  } finally {
    await c.end();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
