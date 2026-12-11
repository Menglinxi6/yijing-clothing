/**
 * RBAC：roles / permissions / role_permissions / user_roles + geo_settings
 */
const mysql = require("mysql2/promise");
const dbCfg = require("./db-config");

const PERMS = [
  ["admin.overview", "查看概览"],
  ["admin.users", "用户管理"],
  ["admin.posts", "内容管理"],
  ["admin.orders", "订单管理"],
  ["admin.merchants", "管家管理"],
  ["admin.banners", "首页轮播"],
  ["admin.roles", "角色权限"],
  ["admin.geo", "位置与可选项"],
  ["admin.feedbacks", "意见反馈"],
];

const ROLES = [
  ["super_admin", "超级管理员", PERMS.map((p) => p[0])],
  [
    "operator",
    "运营",
    [
      "admin.overview",
      "admin.users",
      "admin.posts",
      "admin.orders",
      "admin.merchants",
      "admin.banners",
      "admin.feedbacks",
    ],
  ],
  ["geo_admin", "位置管理员", ["admin.overview", "admin.geo"]],
  [
    "viewer",
    "只读观察",
    [
      "admin.overview",
      "admin.users",
      "admin.posts",
      "admin.orders",
      "admin.merchants",
      "admin.banners",
    ],
  ],
];

(async () => {
  const c = await mysql.createConnection({ ...dbCfg });

  await c.query(`
    CREATE TABLE IF NOT EXISTS roles (
      id INT AUTO_INCREMENT PRIMARY KEY,
      code VARCHAR(64) NOT NULL UNIQUE,
      name VARCHAR(64) NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  await c.query(`
    CREATE TABLE IF NOT EXISTS permissions (
      id INT AUTO_INCREMENT PRIMARY KEY,
      code VARCHAR(64) NOT NULL UNIQUE,
      name VARCHAR(128) NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  await c.query(`
    CREATE TABLE IF NOT EXISTS role_permissions (
      role_id INT NOT NULL,
      permission_id INT NOT NULL,
      PRIMARY KEY (role_id, permission_id),
      KEY idx_rp_perm (permission_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  await c.query(`
    CREATE TABLE IF NOT EXISTS user_roles (
      user_id INT NOT NULL,
      role_id INT NOT NULL,
      PRIMARY KEY (user_id, role_id),
      KEY idx_ur_role (role_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  await c.query(`
    CREATE TABLE IF NOT EXISTS geo_settings (
      id INT PRIMARY KEY,
      enabled_provinces JSON NULL,
      enabled_cities JSON NULL,
      default_radius_km INT NOT NULL DEFAULT 80,
      force_locate TINYINT NOT NULL DEFAULT 0,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  for (const [code, name] of PERMS) {
    await c.query(
      "INSERT IGNORE INTO permissions (code, name) VALUES (?, ?)",
      [code, name]
    );
  }

  for (const [code, name, permCodes] of ROLES) {
    await c.query("INSERT IGNORE INTO roles (code, name) VALUES (?, ?)", [
      code,
      name,
    ]);
    const [[role]] = await c.query("SELECT id FROM roles WHERE code=?", [code]);
    if (!role) continue;
    await c.query("DELETE FROM role_permissions WHERE role_id=?", [role.id]);
    for (const pc of permCodes) {
      const [[perm]] = await c.query("SELECT id FROM permissions WHERE code=?", [
        pc,
      ]);
      if (!perm) continue;
      await c.query(
        "INSERT IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)",
        [role.id, perm.id]
      );
    }
  }

  const [[superRole]] = await c.query(
    "SELECT id FROM roles WHERE code='super_admin'"
  );
  if (superRole) {
    const [admins] = await c.query(
      "SELECT id FROM users WHERE is_admin=1 AND status=1"
    );
    for (const u of admins) {
      await c.query(
        "INSERT IGNORE INTO user_roles (user_id, role_id) VALUES (?, ?)",
        [u.id, superRole.id]
      );
    }
    console.log("super_admin assigned to", admins.length, "users");
  }

  const [[geoRow]] = await c.query("SELECT id FROM geo_settings WHERE id=1");
  if (!geoRow) {
    await c.query(
      `INSERT INTO geo_settings (id, enabled_provinces, enabled_cities, default_radius_km, force_locate)
       VALUES (1, CAST('[]' AS JSON), CAST('[]' AS JSON), 80, 0)`
    );
    console.log("geo_settings default inserted (empty = 全部开放)");
  }

  await c.end();
  console.log("migrate-rbac ok");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
