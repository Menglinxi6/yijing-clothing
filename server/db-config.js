const cfg = {
  host: process.env.DB_HOST || "127.0.0.1",
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "root",
  database: process.env.DB_NAME || "yijing_clothing",
  charset: "utf8mb4",
};

if (process.env.DB_SSL === "true" || process.env.DB_SSL === "1") {
  cfg.ssl = { rejectUnauthorized: false };
}

module.exports = cfg;
