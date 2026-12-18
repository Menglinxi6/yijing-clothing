const cfg = {
  host: process.env.DB_HOST || process.env.MYSQL_HOST || "127.0.0.1",
  port: Number(process.env.DB_PORT || process.env.MYSQL_PORT || 3306),
  user: process.env.DB_USER || process.env.MYSQL_USER || "root",
  password: process.env.DB_PASSWORD || process.env.MYSQL_PASSWORD || "root",
  database: process.env.DB_NAME || process.env.MYSQL_DATABASE || "yijing_clothing",
  charset: "utf8mb4",
};

if (
  process.env.DB_SSL === "true" || process.env.DB_SSL === "1" ||
  process.env.MYSQL_SSL === "true" || process.env.MYSQL_SSL === "1"
) {
  cfg.ssl = { rejectUnauthorized: false };
}

module.exports = cfg;
