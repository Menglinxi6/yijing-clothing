const mysql = require("mysql2/promise");
const dbCfg = require("./db-config");

async function addColumn(c, sql, label) {
  try {
    await c.query(sql);
    console.log("added", label);
  } catch (e) {
    if (e.code !== "ER_DUP_FIELDNAME") throw e;
    console.log(label, "exists");
  }
}

(async () => {
  const c = await mysql.createConnection({ ...dbCfg });
  try {
    await addColumn(
      c,
      "ALTER TABLE posts ADD COLUMN city VARCHAR(40) NOT NULL DEFAULT '' AFTER content",
      "posts.city"
    );
    await addColumn(
      c,
      "ALTER TABLE posts ADD COLUMN address VARCHAR(255) NOT NULL DEFAULT '' AFTER city",
      "posts.address"
    );
    await addColumn(
      c,
      "ALTER TABLE posts ADD COLUMN lng DECIMAL(10,6) NULL AFTER address",
      "posts.lng"
    );
    await addColumn(
      c,
      "ALTER TABLE posts ADD COLUMN lat DECIMAL(10,6) NULL AFTER lng",
      "posts.lat"
    );

    await addColumn(
      c,
      "ALTER TABLE merchants ADD COLUMN city VARCHAR(40) NOT NULL DEFAULT '' AFTER info",
      "merchants.city"
    );
    await addColumn(
      c,
      "ALTER TABLE merchants ADD COLUMN address VARCHAR(255) NOT NULL DEFAULT '' AFTER city",
      "merchants.address"
    );
    await addColumn(
      c,
      "ALTER TABLE merchants ADD COLUMN lng DECIMAL(10,6) NULL AFTER address",
      "merchants.lng"
    );
    await addColumn(
      c,
      "ALTER TABLE merchants ADD COLUMN lat DECIMAL(10,6) NULL AFTER lng",
      "merchants.lat"
    );
  } finally {
    await c.end();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
