const mysql = require("mysql2/promise");
const cfg = require("./db-config");

const poolConfig = {
  ...cfg,
  waitForConnections: true,
  connectionLimit: 10,
};

// 云数据库（如 TiDB / 部分托管 MySQL）需要 SSL
if (process.env.DB_SSL === "true" || process.env.DB_SSL === "1") {
  poolConfig.ssl = { rejectUnauthorized: false };
}

const pool = mysql.createPool(poolConfig);

module.exports = pool;
