const http = require("http");
const mysql = require("mysql2/promise");

function req(method, path, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const data = body ? Buffer.from(JSON.stringify(body), "utf8") : null;
    const r = http.request(
      {
        hostname: "127.0.0.1",
        port: 3000,
        path,
        method,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          ...headers,
          ...(data ? { "Content-Length": data.length } : {}),
        },
      },
      (res) => {
        let buf = "";
        res.setEncoding("utf8");
        res.on("data", (c) => (buf += c));
        res.on("end", () => resolve(JSON.parse(buf)));
      }
    );
    r.on("error", reject);
    if (data) r.write(data);
    r.end();
  });
}

(async () => {
  const reg = await req("POST", "/api/auth/register", {
    nickname: "阿宁",
    account: "aning@test.com",
    password: "123456",
  });
  console.log("reg", reg.message, reg.data && reg.data.nickname);

  const login = await req("POST", "/api/auth/login", {
    account: "aning@test.com",
    password: "123456",
  });
  const uid = login.data.id;

  const an = await req(
    "POST",
    "/api/analyze",
    {
      height: 168,
      weight: 55,
      body_shape: "梨形",
      face_shape: "鹅蛋脸",
      skin_tone: "白皙",
    },
    { "x-user-id": String(uid) }
  );
  console.log("recommend", an.data.body.recommend);
  console.log("hair", an.data.face.hairstyles);
  console.log("colors", an.data.skin.colors);

  const conn = await mysql.createConnection({
    host: "127.0.0.1",
    user: "root",
    password: "root",
    database: "yijing_clothing",
    charset: "utf8mb4",
  });
  await conn.query("UPDATE users SET nickname=? WHERE account=?", ["小美", "xiaomei@test.com"]);
  const [rows] = await conn.query("SELECT id, nickname, account FROM users ORDER BY id");
  console.log("users", rows);
  const [rules] = await conn.query("SELECT rule_type, rule_key FROM style_rules");
  console.log("rules", rules.length);
  await conn.end();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
