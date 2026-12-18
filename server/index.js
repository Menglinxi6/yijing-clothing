const path = require("path");
const fs = require("fs");

/** 加载项目根或 server 目录下的 .env（不覆盖已有环境变量） */
function loadEnvFile() {
  const files = [path.join(__dirname, ".env"), path.join(__dirname, "..", ".env")];
  for (const file of files) {
    if (!fs.existsSync(file)) continue;
    const text = fs.readFileSync(file, "utf8");
    for (const line of text.split(/\r?\n/)) {
      const t = line.trim();
      if (!t || t.startsWith("#")) continue;
      const i = t.indexOf("=");
      if (i < 0) continue;
      const key = t.slice(0, i).trim();
      let val = t.slice(i + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (key && process.env[key] === undefined) process.env[key] = val;
    }
  }
}
loadEnvFile();

const express = require("express");
const cors = require("cors");
const multer = require("multer");
const pool = require("./db");
const {
  OCCASIONS: AI_OCCASIONS,
  QUICK_PROMPTS: AI_QUICK_PROMPTS,
  generateOutfitPlan,
  chatOutfit,
  generateButlerChatReply,
} = require("./ai-outfit");
const alipay = require("./alipay");

const app = express();
const PORT = Number(process.env.PORT || 3000);
const ROOT = path.join(__dirname, "..");
const UPLOAD_DIR = path.join(ROOT, "uploads");

if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

app.use(cors());
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true }));
app.use("/uploads", express.static(UPLOAD_DIR));
app.use("/assets", express.static(path.join(ROOT, "assets")));
app.use("/css", express.static(path.join(ROOT, "css")));
app.use(
  "/js",
  express.static(path.join(ROOT, "js"), {
    setHeaders(res, filePath) {
      if (filePath.endsWith(".js")) {
        res.setHeader("Content-Type", "application/javascript; charset=utf-8");
      }
    },
  })
);
app.use("/pages", express.static(path.join(ROOT, "pages")));
app.use("/admin-web", express.static(path.join(ROOT, "admin-web")));
app.get(["/admin", "/admin/"], (_req, res) => {
  res.redirect(302, "/admin-web/");
});
app.use(express.static(ROOT));

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname) || ".bin";
    cb(null, `${Date.now()}_${Math.random().toString(36).slice(2, 8)}${ext}`);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 80 * 1024 * 1024 },
});

function ok(res, data = null, message = "success") {
  res.json({ code: 0, message, data });
}
function fail(res, message = "error", code = 1) {
  res.status(400).json({ code, message, data: null });
}

/** 从前端 regions.js 解析 REGION_TREE（帖子只存市名，筛省时要用下属城市） */
function loadRegionTree() {
  try {
    const src = fs.readFileSync(path.join(ROOT, "js", "regions.js"), "utf8");
    const key = "const REGION_TREE = ";
    const start = src.indexOf(key);
    if (start < 0) return {};
    const brace = src.indexOf("{", start);
    let depth = 0;
    let end = -1;
    for (let i = brace; i < src.length; i++) {
      const ch = src[i];
      if (ch === "{") depth += 1;
      else if (ch === "}") {
        depth -= 1;
        if (depth === 0) {
          end = i;
          break;
        }
      }
    }
    if (end < 0) return {};
    return Function(`"use strict"; return (${src.slice(brace, end + 1)});`)();
  } catch (_) {
    return {};
  }
}
const REGION_TREE = loadRegionTree();

function citiesInProvince(province) {
  const node = REGION_TREE[province];
  return node ? Object.keys(node) : [];
}

function cityBelongsToProvince(cityName, province) {
  if (!cityName || !province) return false;
  const raw = String(cityName).trim();
  const short = raw.replace(/市$/, "");
  return citiesInProvince(province).some((city) => {
    const cs = city.replace(/市$/, "");
    return city === raw || cs === short || (cs && raw.includes(cs));
  });
}

function locationMatchesRegion(city, address, { province, city: citySel, district }) {
  const c = String(city || "").trim();
  const a = String(address || "").trim();
  const blob = `${c}${a}`;
  const hasProv = province && province !== "不限";
  const hasCity = citySel && citySel !== "不限" && citySel !== "全部";
  const hasDist = district && district !== "不限";
  if (hasCity) {
    const cs = citySel.replace(/市$/, "");
    if (c !== citySel && c !== cs && !blob.includes(cs)) return false;
  } else if (hasProv) {
    const ps = province.replace(/省|市$/, "");
    const byText = blob.includes(province) || (ps && blob.includes(ps));
    const byCity = c && cityBelongsToProvince(c, province);
    if (!byText && !byCity) return false;
  }
  if (hasDist && !blob.includes(district)) return false;
  return true;
}

/** 球面距离（公里），坐标按 GCJ-02/WGS 近似均可 */
function haversineKm(lng1, lat1, lng2, lat2) {
  const toRad = (d) => (Number(d) * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function parseUserGeo(req) {
  const lng = Number(req.query.lng);
  const lat = Number(req.query.lat);
  const nearby = String(req.query.nearby || "") === "1";
  if (!nearby || !Number.isFinite(lng) || !Number.isFinite(lat)) return null;
  return { lng, lat };
}

function filterByServiceRadius(rows, userGeo, getPoint) {
  if (!userGeo) return rows;
  return rows
    .map((row) => {
      const pt = getPoint(row);
      if (!pt || !Number.isFinite(pt.lng) || !Number.isFinite(pt.lat)) {
        return { ...row, distance_km: null, in_range: false };
      }
      const radius = Math.max(1, Number(pt.radiusKm || row.service_radius_km || 80));
      const distance_km = Number(
        haversineKm(userGeo.lng, userGeo.lat, pt.lng, pt.lat).toFixed(1)
      );
      return {
        ...row,
        distance_km,
        service_radius_km: radius,
        in_range: distance_km <= radius,
      };
    })
    .filter((r) => r.in_range)
    .sort((a, b) => (a.distance_km ?? 9999) - (b.distance_km ?? 9999));
}

async function getUser(req) {
  const userId = Number(req.headers["x-user-id"] || req.query.userId || 0);
  if (!userId) return null;
  try {
    const [rows] = await pool.query(
      "SELECT id, nickname, account, avatar, is_merchant, is_admin, wardrobe_unlocked, created_at FROM users WHERE id=? AND status=1",
      [userId]
    );
    return rows[0] || null;
  } catch (e) {
    if (e.code !== "ER_BAD_FIELD_ERROR") throw e;
    const [rows] = await pool.query(
      "SELECT id, nickname, account, avatar, is_merchant, is_admin, created_at FROM users WHERE id=? AND status=1",
      [userId]
    );
    return rows[0] ? { ...rows[0], wardrobe_unlocked: 0 } : null;
  }
}

const WARDROBE_FREE_LIMIT = 2;
const WARDROBE_UNLOCK_FEE = 5.5;
const WARDROBE_MAX_LIMIT = 25;

async function getWardrobeQuota(userId) {
  const [[cnt]] = await pool.query("SELECT COUNT(*) AS c FROM clothes WHERE user_id=?", [userId]);
  let unlocked = 0;
  try {
    const [urows] = await pool.query(
      "SELECT wardrobe_unlocked FROM users WHERE id=? LIMIT 1",
      [userId]
    );
    unlocked = Number(urows[0]?.wardrobe_unlocked || 0) === 1 ? 1 : 0;
  } catch (e) {
    if (e.code !== "ER_BAD_FIELD_ERROR") throw e;
  }
  const count = Number(cnt.c || 0);
  const isUnlocked = unlocked === 1;
  const limit = isUnlocked ? WARDROBE_MAX_LIMIT : WARDROBE_FREE_LIMIT;
  return {
    count,
    freeLimit: WARDROBE_FREE_LIMIT,
    maxLimit: WARDROBE_MAX_LIMIT,
    limit,
    unlocked: isUnlocked,
    canAdd: count < limit,
    unlockFee: WARDROBE_UNLOCK_FEE,
  };
}

function requireAdmin(user) {
  return Boolean(user && Number(user.is_admin) === 1);
}

const ALL_ADMIN_PERMS = [
  "admin.overview",
  "admin.users",
  "admin.posts",
  "admin.orders",
  "admin.merchants",
  "admin.banners",
  "admin.roles",
  "admin.geo",
  "admin.feedbacks",
];

async function ensureAlipayOrdersTable() {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS alipay_orders (
        id INT AUTO_INCREMENT PRIMARY KEY,
        out_trade_no VARCHAR(64) NOT NULL UNIQUE,
        user_id INT NOT NULL,
        fee_type VARCHAR(40) NOT NULL DEFAULT 'wardrobe_unlock',
        amount DECIMAL(10,2) NOT NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'pending',
        trade_no VARCHAR(64) NULL,
        raw_notify MEDIUMTEXT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        paid_at DATETIME NULL,
        KEY idx_alipay_user (user_id),
        KEY idx_alipay_status (status)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
  } catch (e) {
    console.warn("[ensure-alipay-orders]", e.message || e);
  }
}

/** 确保轮播管理权限已写入 RBAC（老库也能用） */
async function ensureBannerAdminPerm() {
  try {
    await pool.query(
      "INSERT IGNORE INTO permissions (code, name) VALUES ('admin.banners', '首页轮播')"
    );
    const [perms] = await pool.query(
      "SELECT id FROM permissions WHERE code='admin.banners' LIMIT 1"
    );
    const permId = perms[0]?.id;
    if (!permId) return;
    for (const code of ["super_admin", "operator"]) {
      const [roles] = await pool.query("SELECT id FROM roles WHERE code=? LIMIT 1", [code]);
      if (!roles[0]) continue;
      await pool.query(
        "INSERT IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)",
        [roles[0].id, permId]
      );
    }
  } catch (e) {
    console.warn("[ensure-banner-perm]", e.message || e);
  }
}

/** RBAC：用户权限码列表（is_admin=1 → 全部后台权限） */
async function getUserPermissions(userId) {
  if (!userId) return [];
  try {
    const [urows] = await pool.query(
      "SELECT is_admin FROM users WHERE id=? LIMIT 1",
      [userId]
    );
    if (Number(urows[0]?.is_admin) === 1) return [...ALL_ADMIN_PERMS];
  } catch (e) {
    if (e.code !== "ER_BAD_FIELD_ERROR") throw e;
  }
  try {
    const [rows] = await pool.query(
      `SELECT DISTINCT p.code
       FROM user_roles ur
       JOIN role_permissions rp ON rp.role_id = ur.role_id
       JOIN permissions p ON p.id = rp.permission_id
       WHERE ur.user_id = ?`,
      [userId]
    );
    return rows.map((r) => r.code);
  } catch (e) {
    if (e.code === "ER_NO_SUCH_TABLE") return [];
    throw e;
  }
}

async function getUserRoles(userId) {
  try {
    const [rows] = await pool.query(
      `SELECT r.id, r.code, r.name
       FROM user_roles ur
       JOIN roles r ON r.id = ur.role_id
       WHERE ur.user_id = ?`,
      [userId]
    );
    return rows;
  } catch (e) {
    if (e.code === "ER_NO_SUCH_TABLE") return [];
    throw e;
  }
}

function hasPerm(perms, code) {
  return Array.isArray(perms) && perms.includes(code);
}

async function requirePerm(user, code) {
  if (!user) return false;
  if (Number(user.is_admin) === 1) return true;
  const perms = user.permissions || (await getUserPermissions(user.id));
  user.permissions = perms;
  return hasPerm(perms, code);
}

const ONLINE_TTL_MS = 45 * 1000;
const onlinePingAt = new Map();

function markUserOnline(userId) {
  const id = Number(userId);
  if (!id) return;
  onlinePingAt.set(id, Date.now());
}

function isUserOnline(userId) {
  const id = Number(userId);
  const seen = Number(onlinePingAt.get(id) || 0);
  return Boolean(seen) && Date.now() - seen <= ONLINE_TTL_MS;
}

setInterval(() => {
  const now = Date.now();
  for (const [id, seen] of onlinePingAt) {
    if (now - Number(seen) > ONLINE_TTL_MS) onlinePingAt.delete(id);
  }
}, 30 * 1000).unref?.();

function sanitizeChatContact(text) {
  return String(text || "")
    .replace(/1[3-9]\d{9}/g, "*****")
    .replace(/(?:\d[\s\-()]{0,3}){7,}/g, "*****")
    .replace(/[Ｑｑ]{2}\s*\d{5,11}/g, "QQ *****");
}

function extractDistrictName(address) {
  const a = String(address || "");
  const afterCity = a.match(/市([\u4e00-\u9fff]{1,6}(?:区|县|旗))/);
  if (afterCity) return afterCity[1];
  const m = a.match(/([\u4e00-\u9fff]{1,6}(?:区|县|旗))/);
  return m ? m[1] : "";
}

/** 对外展示模糊位置：只留城市 + 区县，坐标降精 */
function approxLocation(row, isSelf) {
  const out = { ...row };
  if (isSelf) return out;
  const city = String(out.city || "").trim();
  const district = extractDistrictName(out.address);
  if (district && !city.includes(district.replace(/(区|县|旗)$/, ""))) {
    out.address = district;
  } else {
    out.address = "";
  }
  if (Number.isFinite(Number(out.lng)) && Number.isFinite(Number(out.lat))) {
    out.lng = Number(Number(out.lng).toFixed(1));
    out.lat = Number(Number(out.lat).toFixed(1));
  }
  return out;
}

let butlerOnlineReady = false;
async function ensureButlerOnlineColumn() {
  if (butlerOnlineReady) return;
  const add = async (sql) => {
    try {
      await pool.query(sql);
    } catch (e) {
      if (
        e.code === "ER_DUP_FIELDNAME" ||
        e.errno === 1060 ||
        e.code === "ER_BAD_FIELD_ERROR" ||
        e.errno === 1054
      ) {
        return;
      }
      console.warn("[ensureButlerOnlineColumn]", e.code || "", e.message || e);
    }
  };
  await add("ALTER TABLE merchants ADD COLUMN is_online TINYINT NOT NULL DEFAULT 0");
  await add("ALTER TABLE merchants ADD COLUMN ai_reply_enabled TINYINT NOT NULL DEFAULT 1");
  butlerOnlineReady = true;
}

async function getMerchantByUserId(userId) {
  if (!userId) return null;
  try {
    await ensureButlerOnlineColumn();
  } catch (e) {
    console.warn("[getMerchantByUserId] ensure skipped:", e.message || e);
  }
  try {
    const [rows] = await pool.query(
    `SELECT id, user_id, name, title, category, info, is_online, ai_reply_enabled, status
     FROM merchants WHERE user_id=? LIMIT 1`,
    [userId]
  );
    return rows[0] || null;
  } catch (e) {
    if (e.code === "ER_BAD_FIELD_ERROR" || e.errno === 1054) {
      const [rows] = await pool.query(
        `SELECT id, user_id, name, title, category, info, status
         FROM merchants WHERE user_id=? LIMIT 1`,
        [userId]
      );
      const row = rows[0] || null;
      if (row) {
        row.is_online = 0;
        row.ai_reply_enabled = 1;
      }
      return row;
    }
    throw e;
  }
}

function isButlerAiReplyOn(merchant) {
  // 默认开启：管家离线时自动代回（像淘宝客服）
  return Number(merchant?.ai_reply_enabled ?? 1) === 1 && !isUserOnline(merchant?.user_id);
}

async function butlerAiReplyForMessage({ convId, senderId, peerId, content, merchant }) {
  if (!merchant || !isButlerAiReplyOn(merchant)) return false;
  const [recent] = await pool.query(
    `SELECT sender_id, content, msg_type FROM messages
     WHERE conversation_id=? ORDER BY id DESC LIMIT 12`,
    [convId]
  );
  const history = recent
    .reverse()
    .filter((m) => String(m.msg_type || "text") === "text" && m.content)
    .map((m) => ({
      role: Number(m.sender_id) === Number(senderId) ? "user" : "assistant",
      content: String(m.content),
    }));
  const result = await generateButlerChatReply({ message: content, history, butler: merchant });
  const reply = String(result?.reply || "").trim().slice(0, 500);
  if (!reply) return false;
  await pool.query(
    `INSERT INTO messages (conversation_id, sender_id, content, msg_type, is_read)
     VALUES (?, ?, ?, 'text', 0)`,
    [convId, peerId, reply]
  );
  await pool.query("UPDATE conversations SET updated_at=NOW() WHERE id=?", [convId]);
  return true;
}

let postModerationReady = false;
async function ensurePostModerationColumns() {
  if (postModerationReady) return;
  const add = async (sql) => {
    try {
      await pool.query(sql);
    } catch (e) {
      if (e.code !== "ER_DUP_FIELDNAME" && e.errno !== 1060) throw e;
    }
  };
  await add("ALTER TABLE posts ADD COLUMN visibility VARCHAR(12) NOT NULL DEFAULT 'public'");
  await add("ALTER TABLE posts ADD COLUMN review_status VARCHAR(16) NOT NULL DEFAULT 'normal'");
  await add("ALTER TABLE posts ADD COLUMN review_note VARCHAR(255) NOT NULL DEFAULT ''");
  await pool.query("UPDATE posts SET visibility='public' WHERE visibility IS NULL OR visibility=''");
  await pool.query("UPDATE posts SET review_status='normal' WHERE review_status IS NULL OR review_status=''");
  postModerationReady = true;
}

function isPostPublic(post) {
  return (
    String(post?.visibility || "public") === "public" &&
    String(post?.review_status || "normal") === "normal"
  );
}

/** 平台通知：删除后不随帖子被清理 */
async function createSystemNotice({ userId, actorId, type, content, postId = null }) {
  if (!userId) return;
  await pool.query(
    `INSERT INTO notifications (user_id, actor_id, type, post_id, comment_id, content)
     VALUES (?, ?, ?, ?, NULL, ?)`,
    [
      userId,
      actorId || 0,
      String(type || "system").slice(0, 20),
      postId || null,
      String(content || "").slice(0, 500),
    ]
  );
}

/** 作品互动通知（点赞/收藏/评论/回复），不打扰自己 */
async function createNotification({
  userId,
  actorId,
  type,
  postId = null,
  commentId = null,
  content = "",
}) {
  if (!userId || !actorId || Number(userId) === Number(actorId)) return;
  try {
    await pool.query(
      `INSERT INTO notifications (user_id, actor_id, type, post_id, comment_id, content)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        userId,
        actorId,
        String(type || "").slice(0, 20),
        postId || null,
        commentId || null,
        String(content || "").slice(0, 500),
      ]
    );
  } catch (e) {
    if (e.code === "ER_NO_SUCH_TABLE") return;
    throw e;
  }
}

async function deletePostCascade(postId) {
  await pool.query("DELETE FROM post_likes WHERE post_id=?", [postId]);
  await pool.query("DELETE FROM post_favorites WHERE post_id=?", [postId]);
  await pool.query("DELETE FROM post_comments WHERE post_id=?", [postId]);
  try {
    await pool.query("DELETE FROM notifications WHERE post_id=?", [postId]);
  } catch (e) {
    if (e.code !== "ER_NO_SUCH_TABLE") throw e;
  }
  await pool.query("DELETE FROM posts WHERE id=?", [postId]);
}

/** 管家发布类型（仅穿搭相关） */
const BUTLER_POST_TYPES = ["收纳", "形象管理"];
const BUTLER_MERCHANT_CATEGORIES = ["资深形象", "衣橱管理"];

/** 启动时清掉历史化妆/妆造分类，统一归到穿搭 */
async function scrubMakeupTaxonomy() {
  try {
    await pool.query(
      "UPDATE merchants SET category='资深形象' WHERE category IN ('妆造管理','化妆')"
    );
    await pool.query(
      "UPDATE merchants SET title='形象造型师' WHERE name='周予安' AND title LIKE '%妆%'"
    );
    await pool.query(
      "UPDATE merchants SET title='资深形象顾问', info='擅长通勤穿搭与场合造型，上门搭配建议一站式服务' WHERE name='顾清颜'"
    );
    await pool.query("UPDATE posts SET post_type='形象管理' WHERE post_type='化妆'");
    await pool.query(
      "UPDATE merchant_works SET title='通勤胶囊穿搭', description='职场五件套搭配示范' WHERE title='日常淡妆教程'"
    );
    await pool.query(
      "UPDATE merchant_works SET title='场合造型对比', description='日间/晚宴两套穿搭方案' WHERE title='场合妆造对比'"
    );
    await pool.query(
      "UPDATE merchant_works SET title='发型与穿搭联动', description='脸型匹配领型与整体造型建议' WHERE title='发型与妆容联动'"
    );
    await pool.query(
      "UPDATE merchant_reviews SET content='搭配自然好拍，穿搭建议很实用，会回购。' WHERE content LIKE '%妆造%'"
    );
  } catch (e) {
    console.warn("[scrub-makeup]", e.message || e);
  }
}

function normalizePostType(raw, { required = false } = {}) {
  const t = String(raw || "").trim();
  if (!t) return required ? null : "";
  if (!BUTLER_POST_TYPES.includes(t)) return null;
  return t;
}

function parseJsonArray(val) {
  if (Array.isArray(val)) return val;
  if (val == null || val === "") return [];
  if (typeof val === "object") return Array.isArray(val) ? val : [];
  try {
    const parsed = JSON.parse(val);
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
}

async function loadGeoSettings() {
  try {
    const [rows] = await pool.query(
      "SELECT enabled_provinces, enabled_cities, default_radius_km, force_locate FROM geo_settings WHERE id=1"
    );
    if (!rows.length) {
      return {
        enabled_provinces: [],
        enabled_cities: [],
        default_radius_km: 80,
        force_locate: 0,
      };
    }
    const row = rows[0];
    return {
      enabled_provinces: parseJsonArray(row.enabled_provinces),
      enabled_cities: parseJsonArray(row.enabled_cities),
      default_radius_km: Number(row.default_radius_km) || 80,
      force_locate: Number(row.force_locate) ? 1 : 0,
    };
  } catch (e) {
    if (e.code === "ER_NO_SUCH_TABLE") {
      return {
        enabled_provinces: [],
        enabled_cities: [],
        default_radius_km: 80,
        force_locate: 0,
      };
    }
    throw e;
  }
}

require("./feedback-routes")(app, { pool, getUser, requirePerm, ok, fail });

/* ---------- 认证（手机号 + 验证码） ---------- */
const { isSmsConfigured, sendLoginCode } = require("./sms-aliyun");
const { isSpugConfigured, sendLoginCode: sendViaSpug } = require("./sms-spug");
const PHONE_RE = /^1[3-9]\d{9}$/;
/** 内存验证码：phone|scene -> { code, expireAt }；配齐阿里云短信后真发到手机 */
const SMS_CODES = new Map();
const SMS_TTL_MS = 5 * 60 * 1000;
const SMS_COOLDOWN_MS = 60 * 1000;
const SMS_LAST_SENT = new Map();
/** 单条验证码允许的最大错误次数，超过即作废，防 6 位码暴力枚举 */
const SMS_MAX_ATTEMPTS = 5;
/** 演示模式回显开关：SMS_DEMO_ECHO=1 开、=0 关；未设置时仅非生产环境默认开启 */
const SMS_DEMO_ECHO = (() => {
  const raw = String(process.env.SMS_DEMO_ECHO || "").trim().toLowerCase();
  if (raw === "1" || raw === "true") return true;
  if (raw === "0" || raw === "false") return false;
  return String(process.env.NODE_ENV || "").toLowerCase() !== "production";
})();
/** 定时清理过期验证码与冷却记录，避免长期运行内存膨胀 */
const smsSweeper = setInterval(() => {
  const now = Date.now();
  for (const [k, v] of SMS_CODES) if (now > v.expireAt) SMS_CODES.delete(k);
  for (const [k, t] of SMS_LAST_SENT) if (now - t > SMS_TTL_MS) SMS_LAST_SENT.delete(k);
}, 10 * 60 * 1000);
if (typeof smsSweeper.unref === "function") smsSweeper.unref();

function normalizePhone(input) {
  return String(input || "")
    .trim()
    .replace(/\s+/g, "");
}

function isPhone(input) {
  return PHONE_RE.test(normalizePhone(input));
}

function resolveLoginAccount(body = {}) {
  return normalizePhone(body.phone || body.account);
}

function smsKey(phone, scene) {
  return `${phone}|${scene || "login"}`;
}

function createSmsCode() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

function saveSmsCode(phone, scene, code) {
  SMS_CODES.set(smsKey(phone, scene), {
    code: String(code),
    expireAt: Date.now() + SMS_TTL_MS,
    attempts: 0,
  });
  SMS_LAST_SENT.set(smsKey(phone, scene), Date.now());
}

function consumeSmsCode(phone, scene, code) {
  const key = smsKey(phone, scene);
  const row = SMS_CODES.get(key);
  if (!row) return { ok: false, message: "请先获取验证码" };
  if (Date.now() > row.expireAt) {
    SMS_CODES.delete(key);
    return { ok: false, message: "验证码已过期，请重新获取" };
  }
  if (String(code).trim() !== row.code) {
    row.attempts = (row.attempts || 0) + 1;
    if (row.attempts >= SMS_MAX_ATTEMPTS) {
      SMS_CODES.delete(key);
      return { ok: false, message: "验证码错误次数过多，请重新获取" };
    }
    return { ok: false, message: "验证码错误" };
  }
  SMS_CODES.delete(key); // 一次性消费：校验通过立即作废，禁止重复使用
  return { ok: true };
}

function isAdminClient(req) {
  return String(req.headers["x-admin-client"] || "") === "1";
}

/** forAdmin=true 仅管理端登录/接口返回后台权限；前台永远不带 admin.* */
async function buildAuthUserPayload(row, { forAdmin = false } = {}) {
  if (!forAdmin) {
    return {
      id: row.id,
      nickname: row.nickname,
      account: row.account,
      avatar: row.avatar || null,
      is_merchant: Number(row.is_merchant) || 0,
      is_admin: 0,
      wardrobe_unlocked: row.wardrobe_unlocked,
      permissions: [],
      roles: [],
      can_admin: false,
    };
  }
  const permissions = await getUserPermissions(row.id);
  const roles = await getUserRoles(row.id);
  const hasAdminPerm = permissions.some((p) => String(p).startsWith("admin."));
  return {
    ...row,
    permissions,
    roles,
    can_admin: hasAdminPerm || Number(row.is_admin) === 1,
  };
}

/** 管理端接口：必须带 x-admin-client:1，前台即使超管也不能调 */
async function requireAdminApi(req, res) {
  if (!isAdminClient(req)) {
    fail(res, "请从管理后台登录访问", 403);
    return null;
  }
  const user = await getUser(req);
  if (!user) {
    fail(res, "请先登录", 401);
    return null;
  }
  return user;
}

/** 发送验证码：scene = login | register | admin */
app.post("/api/auth/send-code", async (req, res) => {
  try {
    const phone = resolveLoginAccount(req.body);
    const scene = String(req.body.scene || "login").trim() || "login";
    if (!isPhone(phone)) return fail(res, "请输入正确的11位手机号");
    if (!["login", "register", "admin"].includes(scene)) {
      return fail(res, "验证码场景无效");
    }

    const last = SMS_LAST_SENT.get(smsKey(phone, scene)) || 0;
    const wait = SMS_COOLDOWN_MS - (Date.now() - last);
    if (wait > 0) return fail(res, `请 ${Math.ceil(wait / 1000)} 秒后再获取`);

    if (scene === "register") {
      const [exist] = await pool.query("SELECT id FROM users WHERE account=?", [phone]);
      if (exist.length) return fail(res, "该手机号已注册，请直接登录");
    }
    if (scene === "login" || scene === "admin") {
      const [exist] = await pool.query(
        "SELECT id, is_admin, status FROM users WHERE account=? LIMIT 1",
        [phone]
      );
      if (!exist.length) return fail(res, "该手机号未注册，请先注册");
      if (Number(exist[0].status) !== 1) return fail(res, "账号已停用");
      if (scene === "admin") {
        const payload = await buildAuthUserPayload(exist[0], { forAdmin: true });
        if (!payload.can_admin) return fail(res, "无管理后台权限", 403);
      }
    }

    const code = createSmsCode();
    const useSpug = isSpugConfigured();
    const realSms = useSpug || isSmsConfigured();

    // 发送前先落冷却时间：失败也计入，避免上游异常时被反复轰炸产生费用
    SMS_LAST_SENT.set(smsKey(phone, scene), Date.now());

    if (realSms) {
      try {
        if (useSpug) await sendViaSpug(phone, code);
        else await sendLoginCode(phone, code);
      } catch (smsErr) {
        console.error("[SMS] send fail", smsErr.code || "", smsErr.message, smsErr.requestId || "");
        return fail(res, smsErr.message || "短信发送失败，请稍后重试");
      }
      saveSmsCode(phone, scene, code);
      console.log(`[SMS] ${scene} ${phone} sent via ${useSpug ? "Spug" : "Aliyun"}`);
      ok(res, { expire_in: Math.floor(SMS_TTL_MS / 1000), via: useSpug ? "spug" : "aliyun" }, "验证码已发送到手机");
      return;
    }

    // 未配置短信：演示模式。验证码始终写服务端日志，是否回显给前端由 SMS_DEMO_ECHO 决定
    saveSmsCode(phone, scene, code);
    console.log(`[SMS] demo ${scene} ${phone} => ${code}`);
    if (!SMS_DEMO_ECHO) {
      ok(
        res,
        { expire_in: Math.floor(SMS_TTL_MS / 1000), via: "demo" },
        "验证码已发送（演示模式，请查看服务端日志）"
      );
      return;
    }
    ok(
      res,
      { expire_in: Math.floor(SMS_TTL_MS / 1000), demo_code: code, via: "demo" },
      "验证码已发送（演示模式）"
    );
  } catch (e) {
    console.error(e);
    fail(res, "发送验证码失败");
  }
});

app.post("/api/auth/register", async (req, res) => {
  try {
    const { nickname, code } = req.body;
    const account = resolveLoginAccount(req.body);
    if (!nickname || !account || !code) return fail(res, "请填写完整信息");
    if (!isPhone(account)) return fail(res, "请输入正确的11位手机号");

    // 先判断手机号是否已注册，再消费验证码，避免验证码被白白消耗
    const [exist] = await pool.query("SELECT id FROM users WHERE account=?", [account]);
    if (exist.length) return fail(res, "该手机号已注册");

    const check = consumeSmsCode(account, "register", code);
    if (!check.ok) return fail(res, check.message);

    const [result] = await pool.query(
      "INSERT INTO users (nickname, account, password) VALUES (?, ?, ?)",
      [nickname.trim(), account, `sms_${Date.now()}`]
    );
    const user = await buildAuthUserPayload({
      id: result.insertId,
      nickname: nickname.trim(),
      account,
      avatar: null,
      is_merchant: 0,
      is_admin: 0,
    });
    ok(res, user, "注册成功");
  } catch (e) {
    console.error(e);
    fail(res, "注册失败");
  }
});

app.post("/api/auth/login", async (req, res) => {
  try {
    const { code } = req.body;
    const account = resolveLoginAccount(req.body);
    if (!account || !code) return fail(res, "请输入手机号和验证码");
    if (!isPhone(account)) return fail(res, "请输入正确的11位手机号");

    const check = consumeSmsCode(account, "login", code);
    if (!check.ok) return fail(res, check.message);

    const [rows] = await pool.query(
      "SELECT id, nickname, account, avatar, is_merchant, is_admin FROM users WHERE account=? AND status=1",
      [account]
    );
    if (!rows.length) return fail(res, "该手机号未注册");
    // 前台登录：永不返回后台权限
    ok(res, await buildAuthUserPayload(rows[0], { forAdmin: false }), "登录成功");
  } catch (e) {
    console.error(e);
    fail(res, "登录失败");
  }
});

/** 管理端：手机号 + 验证码，且必须有后台权限 */
app.post("/api/auth/admin-login", async (req, res) => {
  try {
    const { code } = req.body;
    const account = resolveLoginAccount(req.body);
    if (!account || !code) return fail(res, "请输入手机号和验证码");
    if (!isPhone(account)) return fail(res, "请输入正确的11位手机号");

    const check = consumeSmsCode(account, "admin", code);
    if (!check.ok) return fail(res, check.message);

    const [rows] = await pool.query(
      "SELECT id, nickname, account, avatar, is_merchant, is_admin FROM users WHERE account=? AND status=1",
      [account]
    );
    if (!rows.length) return fail(res, "该手机号未注册");
    const user = await buildAuthUserPayload(rows[0], { forAdmin: true });
    if (!user.can_admin) return fail(res, "无管理后台权限", 403);
    ok(res, user, "登录成功");
  } catch (e) {
    console.error(e);
    fail(res, "登录失败");
  }
});

app.get("/api/me", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "未登录", 401);
    const [rows] = await pool.query(
      `SELECT u.id, u.nickname, u.account, u.avatar, u.signature, u.location, u.is_merchant, u.is_admin,
              p.height, p.weight, p.age, p.occupation, p.body_shape, p.face_shape, p.skin_tone
       FROM users u
       LEFT JOIN user_profiles p ON p.user_id = u.id
       WHERE u.id = ?`,
      [user.id]
    );
    const base = rows[0] || user;
    // 前台 /api/me 不暴露后台权限；仅管理端带 x-admin-client:1 时返回
    if (!isAdminClient(req)) {
      ok(res, {
        ...base,
        is_admin: 0,
        permissions: [],
        roles: [],
        can_admin: false,
      });
      return;
    }
    const permissions = await getUserPermissions(user.id);
    const roles = await getUserRoles(user.id);
    const hasAdminPerm = permissions.some((p) => String(p).startsWith("admin."));
    ok(res, {
      ...base,
      permissions,
      roles,
      can_admin: hasAdminPerm || Number(base.is_admin) === 1,
    });
  } catch (e) {
    console.error(e);
    fail(res, "获取用户失败");
  }
});

/** 前台公开：可选省市区白名单（空数组=全部开放） */
app.get("/api/geo/options", async (_req, res) => {
  try {
    const settings = await loadGeoSettings();
    ok(res, settings);
  } catch (e) {
    console.error(e);
    fail(res, "获取位置配置失败");
  }
});

app.post("/api/profile/update", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    const {
      nickname,
      signature,
      location,
      height,
      weight,
      age,
      occupation,
    } = req.body || {};

    if (nickname != null || signature != null || location != null) {
      await pool.query(
        `UPDATE users SET
          nickname = COALESCE(?, nickname),
          signature = COALESCE(?, signature),
          location = COALESCE(?, location)
         WHERE id = ?`,
        [
          nickname != null ? String(nickname).trim() : null,
          signature != null ? String(signature).trim() : null,
          location != null ? String(location).trim() : null,
          user.id,
        ]
      );
    }

    await pool.query(
      `INSERT INTO user_profiles (user_id, height, weight, age, occupation)
       VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         height = COALESCE(VALUES(height), height),
         weight = COALESCE(VALUES(weight), weight),
         age = COALESCE(VALUES(age), age),
         occupation = COALESCE(VALUES(occupation), occupation)`,
      [
        user.id,
        height != null && height !== "" ? Number(height) : null,
        weight != null && weight !== "" ? Number(weight) : null,
        age != null && age !== "" ? Number(age) : null,
        occupation || null,
      ]
    );

    const [rows] = await pool.query(
      `SELECT u.id, u.nickname, u.account, u.avatar, u.signature, u.location, u.is_merchant,
              p.height, p.weight, p.age, p.occupation
       FROM users u
       LEFT JOIN user_profiles p ON p.user_id = u.id
       WHERE u.id = ?`,
      [user.id]
    );
    ok(res, rows[0], "保存成功");
  } catch (e) {
    console.error(e);
    fail(res, "保存失败");
  }
});

async function syncUserDefaultLocation(userId) {
  const [rows] = await pool.query(
    `SELECT address FROM user_addresses
     WHERE user_id=?
     ORDER BY is_default DESC, id DESC
     LIMIT 1`,
    [userId]
  );
  const loc = rows[0]?.address || "";
  await pool.query("UPDATE users SET location=? WHERE id=?", [loc, userId]);
  return loc;
}

async function clearOtherDefaults(userId, keepId = null) {
  if (keepId) {
    await pool.query(
      "UPDATE user_addresses SET is_default=0 WHERE user_id=? AND id<>?",
      [userId, keepId]
    );
  } else {
    await pool.query("UPDATE user_addresses SET is_default=0 WHERE user_id=?", [userId]);
  }
}

// 收货地址列表
app.get("/api/addresses", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    const [rows] = await pool.query(
      `SELECT * FROM user_addresses WHERE user_id=?
       ORDER BY is_default DESC, id DESC`,
      [user.id]
    );
    ok(res, rows);
  } catch (e) {
    console.error(e);
    fail(res, "获取地址失败");
  }
});

// 新增收货地址
app.post("/api/addresses", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    const label = String(req.body?.label || "家").trim() || "家";
    const contact_name = String(req.body?.contact_name || "").trim();
    const phone = String(req.body?.phone || "").trim();
    const address = String(req.body?.address || "").trim();
    const lng = req.body?.lng != null && req.body.lng !== "" ? Number(req.body.lng) : null;
    const lat = req.body?.lat != null && req.body.lat !== "" ? Number(req.body.lat) : null;
    let is_default = Number(req.body?.is_default) === 1 ? 1 : 0;
    if (!address) return fail(res, "请填写详细地址");

    const [cnt] = await pool.query(
      "SELECT COUNT(*) AS c FROM user_addresses WHERE user_id=?",
      [user.id]
    );
    if (Number(cnt[0].c) >= 5) return fail(res, "每人最多保存 5 个地址");
    if (Number(cnt[0].c) === 0) is_default = 1;
    if (is_default) await clearOtherDefaults(user.id);

    const [result] = await pool.query(
      `INSERT INTO user_addresses
       (user_id, label, contact_name, phone, address, lng, lat, is_default)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [user.id, label, contact_name, phone, address, lng, lat, is_default]
    );
    await syncUserDefaultLocation(user.id);
    const [rows] = await pool.query("SELECT * FROM user_addresses WHERE id=?", [
      result.insertId,
    ]);
    ok(res, rows[0], "地址已添加");
  } catch (e) {
    console.error(e);
    fail(res, "添加失败");
  }
});

// 更新收货地址
app.put("/api/addresses/:id", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    const id = Number(req.params.id);
    const [exist] = await pool.query(
      "SELECT * FROM user_addresses WHERE id=? AND user_id=?",
      [id, user.id]
    );
    if (!exist.length) return fail(res, "地址不存在");

    const label = String(req.body?.label ?? exist[0].label).trim() || "家";
    const contact_name = String(req.body?.contact_name ?? exist[0].contact_name ?? "").trim();
    const phone = String(req.body?.phone ?? exist[0].phone ?? "").trim();
    const address = String(req.body?.address ?? exist[0].address ?? "").trim();
    const lng =
      req.body?.lng != null && req.body.lng !== ""
        ? Number(req.body.lng)
        : exist[0].lng;
    const lat =
      req.body?.lat != null && req.body.lat !== ""
        ? Number(req.body.lat)
        : exist[0].lat;
    let is_default =
      req.body?.is_default != null
        ? Number(req.body.is_default) === 1
          ? 1
          : 0
        : Number(exist[0].is_default);

    if (!address) return fail(res, "请填写详细地址");
    if (is_default) await clearOtherDefaults(user.id, id);

    await pool.query(
      `UPDATE user_addresses
       SET label=?, contact_name=?, phone=?, address=?, lng=?, lat=?, is_default=?
       WHERE id=? AND user_id=?`,
      [label, contact_name, phone, address, lng, lat, is_default, id, user.id]
    );
    await syncUserDefaultLocation(user.id);
    const [rows] = await pool.query("SELECT * FROM user_addresses WHERE id=?", [id]);
    ok(res, rows[0], "已保存");
  } catch (e) {
    console.error(e);
    fail(res, "保存失败");
  }
});

// 设为默认地址
app.post("/api/addresses/:id/default", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    const id = Number(req.params.id);
    const [exist] = await pool.query(
      "SELECT id FROM user_addresses WHERE id=? AND user_id=?",
      [id, user.id]
    );
    if (!exist.length) return fail(res, "地址不存在");
    await clearOtherDefaults(user.id, id);
    await pool.query(
      "UPDATE user_addresses SET is_default=1 WHERE id=? AND user_id=?",
      [id, user.id]
    );
    const loc = await syncUserDefaultLocation(user.id);
    ok(res, { id, is_default: 1, location: loc }, "已设为默认地址");
  } catch (e) {
    console.error(e);
    fail(res, "设置失败");
  }
});

// 删除收货地址
app.delete("/api/addresses/:id", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    const id = Number(req.params.id);
    const [exist] = await pool.query(
      "SELECT * FROM user_addresses WHERE id=? AND user_id=?",
      [id, user.id]
    );
    if (!exist.length) return fail(res, "地址不存在");
    const wasDefault = Number(exist[0].is_default) === 1;
    await pool.query("DELETE FROM user_addresses WHERE id=? AND user_id=?", [
      id,
      user.id,
    ]);
    if (wasDefault) {
      const [rest] = await pool.query(
        "SELECT id FROM user_addresses WHERE user_id=? ORDER BY id DESC LIMIT 1",
        [user.id]
      );
      if (rest.length) {
        await pool.query("UPDATE user_addresses SET is_default=1 WHERE id=?", [
          rest[0].id,
        ]);
      }
    }
    await syncUserDefaultLocation(user.id);
    ok(res, { deleted: true }, "已删除");
  } catch (e) {
    console.error(e);
    fail(res, "删除失败");
  }
});

// 点击头像选择并上传
app.post("/api/profile/avatar", upload.single("avatar"), async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    if (!req.file) return fail(res, "请选择图片");
    const avatar = `/uploads/${req.file.filename}`;
    await pool.query("UPDATE users SET avatar=? WHERE id=?", [avatar, user.id]);
    const [rows] = await pool.query(
      `SELECT u.id, u.nickname, u.account, u.avatar, u.signature, u.location, u.is_merchant,
              p.height, p.weight, p.age, p.occupation
       FROM users u
       LEFT JOIN user_profiles p ON p.user_id = u.id
       WHERE u.id = ?`,
      [user.id]
    );
    ok(res, rows[0], "头像已更新");
  } catch (e) {
    console.error(e);
    fail(res, "头像上传失败");
  }
});

const ORDER_COMMISSION = 5;
/** 待付款超时（分钟）后自动改为已失效 */
const UNPAID_EXPIRE_MINUTES = 30;

/** 超时未付的订单标记为已失效（仍出现在「全部」） */
async function expireUnpaidOrders(userId = null) {
  const params = [];
  let sql = `UPDATE orders SET status='已失效'
    WHERE status IN ('待付款','待确认')
      AND created_at < DATE_SUB(NOW(), INTERVAL ${UNPAID_EXPIRE_MINUTES} MINUTE)`;
  if (userId != null) {
    sql += " AND user_id=?";
    params.push(userId);
  }
  try {
    await pool.query(sql, params);
  } catch (e) {
    // created_at 异常时忽略，避免列表整体失败
    if (e.code !== "ER_BAD_FIELD_ERROR") console.error("expireUnpaidOrders", e.message);
  }
}

/** 单笔：若已超时未付则置为已失效并返回最新行 */
async function ensureOrderNotExpired(order) {
  if (!order || !["待付款", "待确认"].includes(order.status)) return order;
  const created = order.created_at ? new Date(order.created_at).getTime() : 0;
  if (!created) return order;
  if (Date.now() - created < UNPAID_EXPIRE_MINUTES * 60 * 1000) return order;
  await pool.query("UPDATE orders SET status=? WHERE id=? AND status IN ('待付款','待确认')", [
    "已失效",
    order.id,
  ]);
  return { ...order, status: "已失效" };
}

/** 给订单补上：平台抽取 / 实收（管家侧结算口径） */
function withOrderMoney(row) {
  if (!row) return row;
  const amount = Number(row.amount || 0);
  const status = String(row.status || "");
  const settled = status === "待评价" || status === "已评价";
  const refunded = status === "退款中" || status === "已退款";
  let platformFee = 0;
  if (row.commission_amount != null && row.commission_amount !== "") {
    platformFee = Number(row.commission_amount) || 0;
  } else if (settled) {
    platformFee = ORDER_COMMISSION;
  } else if (!refunded) {
    // 未结算也展示规则金额，前端用 fee_settled 区分「待抽取 / 已抽取」
    platformFee = ORDER_COMMISSION;
  }
  const merchantReceived = refunded
    ? 0
    : Number(Math.max(0, amount - platformFee).toFixed(2));
  return {
    ...row,
    order_amount: amount,
    platform_fee: platformFee,
    platform_fee_fixed: ORDER_COMMISSION,
    merchant_received: merchantReceived,
    fee_settled: settled && !refunded,
  };
}

function mapOrdersMoney(rows) {
  return (rows || []).map(withOrderMoney);
}

const BUTLER_WELCOME =
  "您好～方便先告诉我：一般什么场合穿、有什么具体要求吗？也可以说下喜欢的风格，我这边可以拍照发给您参考看看～";

async function ensureButlerWelcome(convId, butlerUserId, merchantName) {
  const [cnt] = await pool.query(
    "SELECT COUNT(*) AS c FROM messages WHERE conversation_id=?",
    [convId]
  );
  if (Number(cnt[0].c) > 0) return false;
  const name = merchantName ? `${merchantName}，` : "";
  const text = `您好，我是${name}您的上门管家。${BUTLER_WELCOME}`;
  await pool.query(
    "INSERT INTO messages (conversation_id, sender_id, content, msg_type, is_read) VALUES (?, ?, ?, 'text', 0)",
    [convId, butlerUserId, text]
  );
  await pool.query("UPDATE conversations SET updated_at=NOW() WHERE id=?", [convId]);
  return true;
}

app.post("/api/merchant/upgrade", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    if (Number(user.is_merchant) === 1) return fail(res, "你已经是管家了");

    const category = String(req.body?.category || "").trim();
    const title = String(req.body?.title || "").trim();
    const info = String(req.body?.info || "").trim();
    const city = String(req.body?.city || "").trim();
    const address = String(req.body?.address || "").trim();
    const lng =
      req.body?.lng != null && req.body.lng !== "" ? Number(req.body.lng) : null;
    const lat =
      req.body?.lat != null && req.body.lat !== "" ? Number(req.body.lat) : null;
    let radius = Number(req.body?.service_radius_km);
    if (!Number.isFinite(radius) || radius <= 0) radius = 80;
    radius = Math.min(300, Math.max(5, Math.round(radius)));
    const agreed = Boolean(req.body?.agreed);
    if (!BUTLER_MERCHANT_CATEGORIES.includes(category)) return fail(res, "请选择管家类型");
    if (!title) return fail(res, "请填写职称称呼");
    if (!info || info.length < 6) return fail(res, "请填写主要负责内容");
    if (!city || !address) return fail(res, "请选择你的服务地区和具体位置");
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) {
      return fail(res, "请用地图选点，以便按服务半径匹配客户");
    }
    if (!agreed) return fail(res, "请先阅读并同意《管家须知》");

    await pool.query("UPDATE users SET is_merchant=1 WHERE id=?", [user.id]);

    const name = user.nickname || "新管家";
    const avatar = String(user.avatar || "");
    const [exist] = await pool.query(
      "SELECT id FROM merchants WHERE user_id=? LIMIT 1",
      [user.id]
    );
    if (exist.length) {
      await pool.query(
        `UPDATE merchants
         SET name=?, title=?, category=?, info=?, city=?, address=?, lng=?, lat=?,
             service_radius_km=?, image_url=?, status=1
         WHERE id=?`,
        [name, title, category, info, city, address, lng, lat, radius, avatar, exist[0].id]
      );
    } else {
      await pool.query(
        `INSERT INTO merchants
         (user_id, name, title, category, info, city, address, lng, lat, service_radius_km, image_url, sort, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 99, 1)`,
        [user.id, name, title, category, info, city, address, lng, lat, radius, avatar]
      );
    }

    const [rows] = await pool.query(
      `SELECT u.id, u.nickname, u.account, u.avatar, u.signature, u.location, u.is_merchant
       FROM users u WHERE u.id=?`,
      [user.id]
    );
    ok(res, rows[0] || { is_merchant: 1 }, "已免费升级为管家（每单成功抽取 ¥5）");
  } catch (e) {
    console.error(e);
    fail(res, "升级失败");
  }
});

app.get("/api/merchant/me", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    if (Number(user.is_merchant) !== 1) return fail(res, "你还不是管家");
    const [rows] = await pool.query(
      `SELECT id, name, title, category, info, city, address, lng, lat,
              service_radius_km, image_url, status
       FROM merchants WHERE user_id=? AND status=1 LIMIT 1`,
      [user.id]
    );
    if (!rows.length) return fail(res, "未找到管家资料");
    const online = await getMerchantByUserId(user.id);
    ok(res, {
      ...rows[0],
      is_online: isUserOnline(user.id),
      ai_reply_enabled: Number(online?.ai_reply_enabled || 0) === 1,
    });
  } catch (e) {
    fail(res, "获取管家资料失败");
  }
});

app.put("/api/merchant/online", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    if (Number(user.is_merchant) !== 1) return fail(res, "你还不是管家");
    await ensureButlerOnlineColumn();
    const merchant = await getMerchantByUserId(user.id);
    if (!merchant) return fail(res, "未找到管家资料");
    const nextAi = req.body?.ai_reply_enabled == null
      ? Number(merchant.ai_reply_enabled) === 1
      : Number(req.body.ai_reply_enabled) === 1;
    await pool.query("UPDATE merchants SET ai_reply_enabled=? WHERE user_id=?", [nextAi ? 1 : 0, user.id]);
    ok(res, { is_online: isUserOnline(user.id), ai_reply_enabled: nextAi, auto_reply: !isUserOnline(user.id) && nextAi });
  } catch (e) {
    console.error(e);
    fail(res, "更新在线状态失败");
  }
});

app.put("/api/merchant/location", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    if (Number(user.is_merchant) !== 1) return fail(res, "你还不是管家");

    const city = String(req.body?.city || "").trim();
    const address = String(req.body?.address || "").trim();
    const lng =
      req.body?.lng != null && req.body.lng !== "" ? Number(req.body.lng) : null;
    const lat =
      req.body?.lat != null && req.body.lat !== "" ? Number(req.body.lat) : null;
    let radius = Number(req.body?.service_radius_km);
    if (!Number.isFinite(radius) || radius <= 0) radius = 80;
    radius = Math.min(300, Math.max(5, Math.round(radius)));
    if (!city || !address) return fail(res, "请选择服务地区和具体位置");
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) {
      return fail(res, "请用地图选点保存经纬度");
    }

    const [exist] = await pool.query(
      "SELECT id FROM merchants WHERE user_id=? LIMIT 1",
      [user.id]
    );
    if (!exist.length) return fail(res, "未找到管家资料，请先完成升级");

    await pool.query(
      `UPDATE merchants
       SET city=?, address=?, lng=?, lat=?, service_radius_km=?
       WHERE user_id=?`,
      [city, address, lng, lat, radius, user.id]
    );
    const [rows] = await pool.query(
      `SELECT id, city, address, lng, lat, service_radius_km
       FROM merchants WHERE user_id=? LIMIT 1`,
      [user.id]
    );
    ok(res, rows[0], "服务位置已更新");
  } catch (e) {
    console.error(e);
    fail(res, "更新服务位置失败");
  }
});

app.get("/api/merchants", async (req, res) => {
  try {
    const user = await getUser(req);
    const category = String(req.query.category || "全部");
    const province = String(req.query.province || "").trim();
    const city = String(req.query.city || "").trim();
    const district = String(req.query.district || "").trim();
    const userGeo = parseUserGeo(req);
    let sql = "SELECT * FROM merchants WHERE status=1 AND user_id IS NOT NULL";
    const params = [];
    if (category && category !== "全部") {
      sql += " AND category=?";
      params.push(category);
    }
    // 省市区联动：有市时按市筛；仅有省时按该省下属城市（帖子/名片通常不写「河北省」）
    const hasCityFilter = city && city !== "不限" && city !== "全部";
    if (province && province !== "不限" && !hasCityFilter) {
      const cities = citiesInProvince(province);
      if (cities.length) {
        const ph = cities.map(() => "?").join(",");
        sql += ` AND (city IN (${ph}) OR address LIKE ? OR city LIKE ?)`;
        params.push(...cities, `%${province}%`, `%${province.replace(/省|市$/, "")}%`);
      } else {
        sql += " AND (address LIKE ? OR city LIKE ?)";
        params.push(`%${province}%`, `%${province.replace(/省|市$/, "")}%`);
      }
    }
    if (hasCityFilter) {
      sql += " AND (city=? OR city=? OR address LIKE ?)";
      params.push(city, city.replace(/市$/, ""), `%${city.replace(/市$/, "")}%`);
    }
    if (district && district !== "不限") {
      sql += " AND address LIKE ?";
      params.push(`%${district}%`);
    }
    sql += " ORDER BY sort ASC, id ASC";
    let [rows] = await pool.query(sql, params);
    const hasRegion =
      (province && province !== "不限") ||
      (city && city !== "不限" && city !== "全部") ||
      (district && district !== "不限");
    if (userGeo && !hasRegion) {
      rows = filterByServiceRadius(rows, userGeo, (m) => ({
        lng: Number(m.lng),
        lat: Number(m.lat),
        radiusKm: Number(m.service_radius_km || 80),
      }));
    }
    ok(res, rows.map((r) => approxLocation(r, Number(r.user_id) === Number(user?.id))));
  } catch (e) {
    fail(res, "获取管家失败");
  }
});

app.get("/api/merchants/cities", async (_req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT city, COUNT(*) AS c FROM merchants
       WHERE status=1 AND IFNULL(city,'')<>''
       GROUP BY city ORDER BY c DESC, city ASC`
    );
    ok(res, rows.map((r) => r.city).filter(Boolean));
  } catch (e) {
    fail(res, "获取地区失败");
  }
});

app.get("/api/merchants/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [rows] = await pool.query("SELECT * FROM merchants WHERE id=? AND status=1", [id]);
    if (!rows.length) return fail(res, "管家不存在");
    const me = await getUser(req);
    ok(res, approxLocation(rows[0], Number(rows[0].user_id) === Number(me?.id)));
  } catch (e) {
    fail(res, "获取管家失败");
  }
});

function parseJsonArray(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  try {
    const v = typeof raw === "string" ? JSON.parse(raw) : raw;
    return Array.isArray(v) ? v : [];
  } catch (_) {
    return [];
  }
}

// 点击管家图片：查看不同用户评价（真实订单评价 + 展示评价）
app.get("/api/merchants/:id/reviews", async (req, res) => {
  try {
    const merchantId = Number(req.params.id);
    const [merchants] = await pool.query(
      "SELECT * FROM merchants WHERE id=? AND status=1",
      [merchantId]
    );
    if (!merchants.length) return fail(res, "管家不存在");

    const [orderReviews] = await pool.query(
      `SELECT o.id, o.rating, o.review_content AS content, o.review_images AS images,
              o.reviewed_at AS created_at, COALESCE(u.nickname, '用户') AS user_name, 'order' AS source
       FROM orders o
       LEFT JOIN users u ON u.id = o.user_id
       WHERE o.merchant_id=? AND o.status='已评价' AND o.rating IS NOT NULL
       ORDER BY o.reviewed_at DESC, o.id DESC`,
      [merchantId]
    );

    const [showcase] = await pool.query(
      `SELECT id, rating, content, images, created_at, user_name, 'showcase' AS source
       FROM merchant_reviews
       WHERE merchant_id=?
       ORDER BY created_at DESC, id DESC`,
      [merchantId]
    );

    const list = [...orderReviews, ...showcase].map((r) => ({
      ...r,
      images: parseJsonArray(r.images),
    }));

    ok(res, { merchant: merchants[0], reviews: list });
  } catch (e) {
    console.error(e);
    fail(res, "获取评价失败");
  }
});

// 点击管家名字：查看作品集
app.get("/api/merchants/:id/works", async (req, res) => {
  try {
    const merchantId = Number(req.params.id);
    const [merchants] = await pool.query(
      "SELECT * FROM merchants WHERE id=? AND status=1",
      [merchantId]
    );
    if (!merchants.length) return fail(res, "管家不存在");

    const [works] = await pool.query(
      `SELECT * FROM merchant_works
       WHERE merchant_id=?
       ORDER BY sort ASC, id ASC`,
      [merchantId]
    );
    ok(res, { merchant: merchants[0], works });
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
      try {
        const [rows] = await pool.query(
          `SELECT id, content, media_url, media_type, post_type, city, address, like_count, comment_count, created_at
           FROM posts
           WHERE user_id=?
           ORDER BY created_at DESC, id DESC
           LIMIT 30`,
          [m.user_id]
        );
        posts = rows;
      } catch (e) {
        // 列/表缺失时降级：只取最通用字段，绝不因 schema 差异导致 500
        if (e.code !== "ER_BAD_FIELD_ERROR" && e.code !== "ER_NO_SUCH_TABLE") throw e;
        try {
          const [rows] = await pool.query(
            `SELECT * FROM posts WHERE user_id=? ORDER BY created_at DESC, id DESC LIMIT 30`,
            [m.user_id]
          );
          posts = rows;
        } catch (_) {
          posts = [];
        }
      }
    }

    let works = [];
    try {
      const [rows] = await pool.query(
        `SELECT id, title, description, image_url FROM merchant_works
         WHERE merchant_id=? ORDER BY sort ASC, id ASC LIMIT 12`,
        [merchantId]
      );
      works = rows;
    } catch (e) {
      if (e.code !== "ER_NO_SUCH_TABLE" && e.code !== "ER_BAD_FIELD_ERROR") throw e;
    }

    let review_count = 0;
    try {
      const [[cnt]] = await pool.query(
        `SELECT
           (SELECT COUNT(*) FROM orders o WHERE o.merchant_id=? AND o.status='已评价') +
           (SELECT COUNT(*) FROM merchant_reviews r WHERE r.merchant_id=?) AS review_count`,
        [merchantId, merchantId]
      );
      review_count = Number(cnt?.review_count) || 0;
    } catch (e) {
      if (e.code !== "ER_NO_SUCH_TABLE" && e.code !== "ER_BAD_FIELD_ERROR") throw e;
    }

    const me = await getUser(req);
    let followed = false;
    let fans_count = 0;
    if (m.user_id) {
      try {
        const [[fc]] = await pool.query(
          "SELECT COUNT(*) AS c FROM follows WHERE following_id=?",
          [m.user_id]
        );
        fans_count = Number(fc?.c) || 0;
      } catch (e) {
        if (e.code !== "ER_NO_SUCH_TABLE" && e.code !== "ER_BAD_FIELD_ERROR") throw e;
      }
      if (me) {
        try {
          const [fr] = await pool.query(
            "SELECT id FROM follows WHERE follower_id=? AND following_id=? LIMIT 1",
            [me.id, m.user_id]
          );
          followed = fr.length > 0;
        } catch (e) {
          if (e.code !== "ER_NO_SUCH_TABLE" && e.code !== "ER_BAD_FIELD_ERROR") throw e;
        }
      }
    }

    ok(res, {
      merchant: approxLocation(m, Number(m.user_id) === Number(me?.id)),
      posts,
      works,
      review_count,
      fans_count,
      followed,
    });
  } catch (e) {
    console.error(e);
    fail(res, "获取管家主页失败");
  }
});

/** 诊断：管家主页每步执行结果（仅调试，看哪一步挂） */
app.get("/api/debug/merchant-home/:id", async (req, res) => {
  const out = { steps: [] };
  const step = async (name, fn) => {
    try {
      const v = await fn();
      out.steps.push({ name, ok: true, info: v });
      return v;
    } catch (e) {
      out.steps.push({ name, ok: false, error: e.message, code: e.code });
      return null;
    }
  };
  const merchantId = Number(req.params.id);
  const m = await step("merchant", () =>
    pool.query("SELECT * FROM merchants WHERE id=? AND status=1", [merchantId]).then((r) => r[0][0] || null)
  );
  if (m?.user_id) {
    await step("posts", () =>
      pool.query("SELECT COUNT(*) AS c FROM posts WHERE user_id=?", [m.user_id]).then((r) => r[0][0])
    );
    await step("user", () =>
      pool.query("SELECT id, nickname, account, is_merchant, avatar FROM users WHERE id=?", [m.user_id]).then((r) => r[0][0] || null)
    );
  }
  await step("works", () =>
    pool.query("SELECT COUNT(*) AS c FROM merchant_works WHERE merchant_id=?", [merchantId]).then((r) => r[0][0])
  );
  await step("reviews", () =>
    pool.query("SELECT COUNT(*) AS c FROM merchant_reviews WHERE merchant_id=?", [merchantId]).then((r) => r[0][0])
  );
  await step("orders", () =>
    pool.query("SELECT COUNT(*) AS c FROM orders WHERE merchant_id=? AND status='已评价'", [merchantId]).then((r) => r[0][0])
  );
  await step("follows", () =>
    pool.query("SELECT COUNT(*) AS c FROM follows WHERE following_id=?", [m?.user_id || 0]).then((r) => r[0][0])
  );
  ok(res, out);
});

app.get("/api/merchant-categories", async (_req, res) => {
  try {
    ok(res, ["全部", ...BUTLER_MERCHANT_CATEGORIES]);
  } catch (e) {
    fail(res, "获取分类失败");
  }
});

// 立刻预约了解：先进入聊天沟通，不直接下单
app.post("/api/merchants/:id/consult", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    const merchantId = Number(req.params.id);
    const [merchants] = await pool.query(
      "SELECT * FROM merchants WHERE id=? AND status=1",
      [merchantId]
    );
    if (!merchants.length) return fail(res, "管家不存在");
    const merchant = merchants[0];
    if (!merchant.user_id) return fail(res, "该管家暂未开通咨询");

    const peerId = merchant.user_id;
    if (peerId === user.id) return fail(res, "不能咨询自己");

    const a = Math.min(user.id, peerId);
    const b = Math.max(user.id, peerId);
    let convId;
    const [exist] = await pool.query(
      "SELECT id FROM conversations WHERE user_a=? AND user_b=?",
      [a, b]
    );
    if (exist.length) {
      convId = exist[0].id;
      await pool.query("UPDATE conversations SET merchant_id=? WHERE id=?", [
        merchantId,
        convId,
      ]);
    } else {
      const [result] = await pool.query(
        "INSERT INTO conversations (user_a, user_b, merchant_id) VALUES (?, ?, ?)",
        [a, b, merchantId]
      );
      convId = result.insertId;
    }

    // 管家首句自动问候（场合/穿搭要求，并可拍照分享）
    await ensureButlerWelcome(convId, peerId, merchant.name);

    ok(res, {
      conversation_id: convId,
      merchant_id: merchantId,
      merchant_name: merchant.name,
      peer_id: peerId,
    });
  } catch (e) {
    console.error(e);
    fail(res, "发起咨询失败");
  }
});

app.get("/api/orders", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    await expireUnpaidOrders(user.id);
    const tab = String(req.query.tab || "全部");
    let where = "o.user_id=?";
    const params = [user.id];
    if (tab === "待付款") {
      where += " AND o.status IN ('待付款','待确认')";
    } else if (tab === "待收货") {
      where += " AND o.status='待收货'";
    } else if (tab === "退款详情") {
      where += " AND o.status IN ('退款中','已退款')";
    } else if (tab === "评价") {
      where += " AND o.status IN ('待评价','已评价')";
    }
    // 「全部」含已失效；待付款不含已失效
    const [rows] = await pool.query(
      `SELECT o.*, m.name AS merchant_name, m.image_url,
              pf.amount AS commission_amount
       FROM orders o
       LEFT JOIN merchants m ON m.id = o.merchant_id
       LEFT JOIN platform_fees pf ON pf.order_id = o.id AND pf.fee_type = 'commission'
       WHERE ${where}
       ORDER BY o.id DESC`,
      params
    );
    ok(res, mapOrdersMoney(rows));
  } catch (e) {
    fail(res, "获取订单失败");
  }
});

// 管家查看客户订单（仅认证管家）
app.get("/api/orders/clients", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    if (!Number(user.is_merchant)) return fail(res, "仅管家可查看客户订单", 403);
    await expireUnpaidOrders();

    const [merchants] = await pool.query(
      "SELECT id, name FROM merchants WHERE user_id=? AND status=1 LIMIT 1",
      [user.id]
    );
    if (!merchants.length) return ok(res, []);

    const merchantId = merchants[0].id;
    const tab = String(req.query.tab || "全部");
    let where = "o.merchant_id=?";
    const params = [merchantId];
    if (tab === "待付款") {
      where += " AND o.status IN ('待付款','待确认')";
    } else if (tab === "待收货") {
      where += " AND o.status='待收货'";
    } else if (tab === "退款详情") {
      where += " AND o.status IN ('退款中','已退款')";
    } else if (tab === "评价") {
      where += " AND o.status IN ('待评价','已评价')";
    }

    const [rows] = await pool.query(
      `SELECT o.*, u.nickname AS customer_name, u.account AS customer_account,
              m.name AS merchant_name, m.image_url,
              pf.amount AS commission_amount
       FROM orders o
       JOIN users u ON u.id = o.user_id
       LEFT JOIN merchants m ON m.id = o.merchant_id
       LEFT JOIN platform_fees pf ON pf.order_id = o.id AND pf.fee_type = 'commission'
       WHERE ${where}
       ORDER BY o.id DESC`,
      params
    );
    ok(res, mapOrdersMoney(rows));
  } catch (e) {
    console.error(e);
    fail(res, "获取客户订单失败");
  }
});

app.post("/api/orders", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    const { merchant_id, title, amount } = req.body || {};
    if (!merchant_id) return fail(res, "请选择管家");
    const [m] = await pool.query("SELECT * FROM merchants WHERE id=?", [merchant_id]);
    if (!m.length) return fail(res, "管家不存在");
    const [result] = await pool.query(
      `INSERT INTO orders (user_id, merchant_id, title, amount, status)
       VALUES (?, ?, ?, ?, '待付款')`,
      [
        user.id,
        merchant_id,
        title || `预约${m[0].name}·上门管家`,
        amount != null ? amount : 99,
      ]
    );
    ok(res, { id: result.insertId }, "预约成功，请尽快付款");
  } catch (e) {
    fail(res, "预约失败");
  }
});

app.get("/api/orders/:id", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    const orderId = Number(req.params.id);

    // 买家本人，或该单所属管家，均可查看详情
    let merchantId = null;
    if (Number(user.is_merchant) === 1) {
      const [merchants] = await pool.query(
        "SELECT id FROM merchants WHERE user_id=? AND status=1 LIMIT 1",
        [user.id]
      );
      merchantId = merchants[0]?.id || null;
    }

    const [rows] = await pool.query(
      `SELECT o.*, m.name AS merchant_name, m.image_url, m.title AS merchant_title,
              u.nickname AS customer_name, u.account AS customer_account,
              pf.amount AS commission_amount
       FROM orders o
       LEFT JOIN merchants m ON m.id = o.merchant_id
       LEFT JOIN users u ON u.id = o.user_id
       LEFT JOIN platform_fees pf ON pf.order_id = o.id AND pf.fee_type = 'commission'
       WHERE o.id=? AND (o.user_id=? ${merchantId ? "OR o.merchant_id=?" : ""})`,
      merchantId ? [orderId, user.id, merchantId] : [orderId, user.id]
    );
    if (!rows.length) return fail(res, "订单不存在");
    const fresh = await ensureOrderNotExpired(rows[0]);
    const row = withOrderMoney(fresh);
    row.viewer_role =
      Number(row.user_id) === Number(user.id)
        ? "buyer"
        : merchantId && Number(row.merchant_id) === Number(merchantId)
          ? "merchant"
          : "buyer";
    ok(res, row);
  } catch (e) {
    fail(res, "获取订单失败");
  }
});

// 管家处理客户订单（同意退款等）
app.post("/api/orders/:id/merchant-action", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    if (!Number(user.is_merchant)) return fail(res, "仅管家可操作", 403);

    const orderId = Number(req.params.id);
    const action = String(req.body?.action || "");
    const [merchants] = await pool.query(
      "SELECT id FROM merchants WHERE user_id=? AND status=1 LIMIT 1",
      [user.id]
    );
    if (!merchants.length) return fail(res, "未找到管家资料");

    const [rows] = await pool.query("SELECT * FROM orders WHERE id=? AND merchant_id=?", [
      orderId,
      merchants[0].id,
    ]);
    if (!rows.length) return fail(res, "订单不存在或无权处理");
    const order = rows[0];

    if (action === "approve_refund") {
      if (order.status !== "退款中") return fail(res, "当前不是退款中状态");
      await pool.query("UPDATE orders SET status=? WHERE id=?", ["已退款", orderId]);
      return ok(res, { id: orderId, status: "已退款" }, "已同意退款");
    }

    return fail(res, "未知操作");
  } catch (e) {
    console.error(e);
    fail(res, "处理失败");
  }
});

app.post("/api/orders/:id/status", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    const orderId = Number(req.params.id);
    const action = String(req.body?.action || "");
    const [rows] = await pool.query("SELECT * FROM orders WHERE id=? AND user_id=?", [
      orderId,
      user.id,
    ]);
    if (!rows.length) return fail(res, "订单不存在");
    const order = await ensureOrderNotExpired(rows[0]);
    let nextStatus = order.status;
    let message = "状态已更新";

    if (action === "pay") {
      if (order.status === "已失效") return fail(res, "订单已超过30分钟未付款，已失效");
      if (!["待付款", "待确认"].includes(order.status)) return fail(res, "当前状态不可付款");
      const {
        address,
        remark,
        service_date,
        time_start,
        time_end,
        lng,
        lat,
        contact_name,
        contact_phone,
      } = req.body || {};
      if (!address) return fail(res, "请填写上门地址");
      if (!service_date) return fail(res, "请选择上门日期");
      if (!time_start || !time_end) return fail(res, "请选择上门时段");
      const cName = String(contact_name || "").trim();
      const cPhone = String(contact_phone || "").trim();
      try {
        await pool.query(
          `UPDATE orders SET address=?, contact_name=?, contact_phone=?, remark=?,
           service_date=?, time_start=?, time_end=?, lng=?, lat=?
           WHERE id=?`,
          [
            address,
            cName,
            cPhone,
            remark || "",
            service_date,
            time_start,
            time_end,
            lng || null,
            lat || null,
            orderId,
          ]
        );
      } catch (colErr) {
        // 未跑 migrate-order-contact 时回退旧字段
        if (colErr && colErr.code === "ER_BAD_FIELD_ERROR") {
          await pool.query(
            `UPDATE orders SET address=?, remark=?, service_date=?, time_start=?, time_end=?, lng=?, lat=?
             WHERE id=?`,
            [
              address,
              remark || "",
              service_date,
              time_start,
              time_end,
              lng || null,
              lat || null,
              orderId,
            ]
          );
        } else {
          throw colErr;
        }
      }
      nextStatus = "待收货";
      message = "付款成功，等待上门服务";
    } else if (action === "receive") {
      if (order.status !== "待收货") return fail(res, "当前状态不可确认收货");
      nextStatus = "待评价";
      message = "已确认收货，欢迎评价";
      // 订单成功：平台从该单抽成 5 元（记在管家名下）
      try {
        const [mrows] = await pool.query(
          "SELECT user_id FROM merchants WHERE id=? LIMIT 1",
          [order.merchant_id]
        );
        const merchantUserId = mrows[0]?.user_id || null;
        if (merchantUserId) {
          const [dup] = await pool.query(
            "SELECT id FROM platform_fees WHERE order_id=? AND fee_type='commission' LIMIT 1",
            [orderId]
          );
          if (!dup.length) {
            await pool.query(
              `INSERT INTO platform_fees (user_id, order_id, fee_type, amount, remark)
               VALUES (?, ?, 'commission', ?, ?)`,
              [
                merchantUserId,
                orderId,
                ORDER_COMMISSION,
                `订单#${orderId}成功，平台抽成`,
              ]
            );
          }
        }
      } catch (feeErr) {
        console.error("commission fee", feeErr);
      }
    } else if (action === "refund") {
      // 未付款不能退款；仅已付款（待收货）可申请
      if (["待付款", "待确认", "已失效"].includes(order.status)) {
        return fail(res, "未付款订单不能申请退款");
      }
      if (order.status !== "待收货") {
        return fail(res, "当前状态不可申请退款");
      }
      nextStatus = "退款中";
      message = "已提交退款申请";
    } else if (action === "refund_done") {
      if (order.status !== "退款中") return fail(res, "当前不是退款中");
      nextStatus = "已退款";
      message = "退款已完成";
    } else if (action === "review") {
      return fail(res, "请前往评价页提交评价");
    } else {
      return fail(res, "未知操作");
    }

    await pool.query("UPDATE orders SET status=? WHERE id=?", [nextStatus, orderId]);
    ok(res, { id: orderId, status: nextStatus }, message);
  } catch (e) {
    fail(res, "更新订单失败");
  }
});

app.post("/api/orders/:id/review", upload.array("images", 6), async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    const orderId = Number(req.params.id);
    const rating = Number(req.body.rating || 0);
    const content = String(req.body.content || "").trim();

    if (!rating || rating < 1 || rating > 5) return fail(res, "请选择 1-5 星评价");
    if (!content) return fail(res, "请填写评价内容");

    const [rows] = await pool.query("SELECT * FROM orders WHERE id=? AND user_id=?", [
      orderId,
      user.id,
    ]);
    if (!rows.length) return fail(res, "订单不存在");
    if (rows[0].status !== "待评价") return fail(res, "当前订单不可评价");

    const images = (req.files || []).map((f) => `/uploads/${f.filename}`);
    await pool.query(
      `UPDATE orders
       SET status='已评价', rating=?, review_content=?, review_images=?, reviewed_at=NOW()
       WHERE id=?`,
      [rating, content, JSON.stringify(images), orderId]
    );
    ok(
      res,
      { id: orderId, status: "已评价", rating, review_content: content, review_images: images },
      "评价成功"
    );
  } catch (e) {
    console.error(e);
    fail(res, "评价失败");
  }
});


app.get("/api/posts/mine", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    const [rows] = await pool.query(
      `SELECT p.*, u.nickname, u.avatar,
        EXISTS(SELECT 1 FROM post_likes pl WHERE pl.post_id=p.id AND pl.user_id=?) AS liked,
        EXISTS(SELECT 1 FROM post_favorites pf WHERE pf.post_id=p.id AND pf.user_id=?) AS favorited,
        (SELECT COUNT(*) FROM post_comments pc WHERE pc.post_id=p.id) AS comment_count
       FROM posts p
       JOIN users u ON u.id=p.user_id
       WHERE p.user_id=?
       ORDER BY p.created_at DESC`,
      [user.id, user.id, user.id]
    );
    ok(res, rows);
  } catch (e) {
    fail(res, "获取我的穿搭失败");
  }
});

app.get("/api/posts/liked", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    const [rows] = await pool.query(
      `SELECT p.*, u.nickname, u.avatar, u.is_merchant,
        m.id AS merchant_id,
        1 AS liked,
        EXISTS(SELECT 1 FROM post_favorites pf WHERE pf.post_id=p.id AND pf.user_id=?) AS favorited,
        (SELECT COUNT(*) FROM post_comments pc WHERE pc.post_id=p.id) AS comment_count
       FROM post_likes pl
       JOIN posts p ON p.id=pl.post_id
       JOIN users u ON u.id=p.user_id
       LEFT JOIN merchants m ON m.user_id=p.user_id AND m.status=1
       WHERE pl.user_id=?
       ORDER BY pl.id DESC
       LIMIT 100`,
      [user.id, user.id]
    );
    ok(res, rows);
  } catch (e) {
    fail(res, "获取喜欢失败");
  }
});

app.get("/api/posts/favorited", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    const [rows] = await pool.query(
      `SELECT p.*, u.nickname, u.avatar, u.is_merchant,
        m.id AS merchant_id,
        EXISTS(SELECT 1 FROM post_likes pl WHERE pl.post_id=p.id AND pl.user_id=?) AS liked,
        1 AS favorited,
        (SELECT COUNT(*) FROM post_comments pc WHERE pc.post_id=p.id) AS comment_count
       FROM post_favorites pf
       JOIN posts p ON p.id=pf.post_id
       JOIN users u ON u.id=p.user_id
       LEFT JOIN merchants m ON m.user_id=p.user_id AND m.status=1
       WHERE pf.user_id=?
       ORDER BY pf.id DESC
       LIMIT 100`,
      [user.id, user.id]
    );
    ok(res, rows);
  } catch (e) {
    fail(res, "获取收藏失败");
  }
});

/* ---------- 首页轮播 ---------- */
app.get("/api/banners", async (_req, res) => {
  try {
    const [rows] = await pool.query(
      "SELECT id, title, subtitle, image_url, sort FROM banners WHERE status=1 ORDER BY sort ASC, id ASC"
    );
    ok(res, rows);
  } catch (e) {
    fail(res, "获取轮播失败");
  }
});

// 逆地理编码：坐标 -> 真实地址
function deltaWgsGcj(lng, lat) {
  const PI = Math.PI;
  const a = 6378245.0;
  const ee = 0.00669342162296594323;
  const transformLat = (x, y) => {
    let ret =
      -100 + 2 * x + 3 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
    ret += ((20 * Math.sin(6 * x * PI) + 20 * Math.sin(2 * x * PI)) * 2) / 3;
    ret += ((20 * Math.sin(y * PI) + 40 * Math.sin((y / 3) * PI)) * 2) / 3;
    ret += ((160 * Math.sin((y / 12) * PI) + 320 * Math.sin((y * PI) / 30)) * 2) / 3;
    return ret;
  };
  const transformLng = (x, y) => {
    let ret =
      300 + x + 2 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
    ret += ((20 * Math.sin(6 * x * PI) + 20 * Math.sin(2 * x * PI)) * 2) / 3;
    ret += ((20 * Math.sin(x * PI) + 40 * Math.sin((x / 3) * PI)) * 2) / 3;
    ret += ((150 * Math.sin((x / 12) * PI) + 300 * Math.sin((x / 30) * PI)) * 2) / 3;
    return ret;
  };
  let dLat = transformLat(lng - 105.0, lat - 35.0);
  let dLng = transformLng(lng - 105.0, lat - 35.0);
  const radLat = (lat / 180.0) * PI;
  let magic = Math.sin(radLat);
  magic = 1 - ee * magic * magic;
  const sqrtMagic = Math.sqrt(magic);
  dLat = (dLat * 180.0) / (((a * (1 - ee)) / (magic * sqrtMagic)) * PI);
  dLng = (dLng * 180.0) / ((a / sqrtMagic) * Math.cos(radLat) * PI);
  return { dLng, dLat };
}

function wgs84ToGcj02Server(lng, lat) {
  const out =
    lng < 72.004 || lng > 137.8347 || lat < 0.8293 || lat > 55.8271;
  if (out) return { lng, lat };
  const { dLng, dLat } = deltaWgsGcj(lng, lat);
  return {
    lng: Number((lng + dLng).toFixed(6)),
    lat: Number((lat + dLat).toFixed(6)),
  };
}

function gcj02ToWgs84Server(lng, lat) {
  const out =
    lng < 72.004 || lng > 137.8347 || lat < 0.8293 || lat > 55.8271;
  if (out) return { lng, lat };
  const { dLng, dLat } = deltaWgsGcj(lng, lat);
  return {
    lng: Number((lng - dLng).toFixed(6)),
    lat: Number((lat - dLat).toFixed(6)),
  };
}

function cleanCnAddress(text) {
  return String(text || "")
    .replace(/中华人民共和国/g, "")
    .replace(/中国/g, "")
    .replace(/\s+/g, "")
    .replace(/,{2,}/g, "")
    .trim();
}

function uniqAddressParts(parts) {
  const cleaned = parts
    .map((x) => cleanCnAddress(x))
    .filter((x) => x && x.length > 1 && !/共和国|行政区划/.test(x));
  const out = [];
  for (const p of cleaned) {
    if (out.some((o) => o.includes(p) || p.includes(o))) {
      // 保留更具体（更长）的那段
      const i = out.findIndex((o) => o.includes(p) || p.includes(o));
      if (i >= 0 && p.length > out[i].length) out[i] = p;
      continue;
    }
    out.push(p);
  }
  return out;
}

app.get("/api/geocode/reverse", async (req, res) => {
  try {
    const lng = Number(req.query.lng);
    const lat = Number(req.query.lat);
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) {
      return fail(res, "坐标无效");
    }

    const clientKey = String(req.query.key || req.headers["x-amap-key"] || "").trim();
    const amapKey = clientKey || process.env.AMAP_KEY || process.env.AMAP_WEB_KEY || "";
    const coordType = String(req.query.coordType || "wgs84").toLowerCase();
    const isGcj = coordType === "gcj02" || coordType === "gcj";
    const gcj = isGcj ? { lng, lat } : wgs84ToGcj02Server(lng, lat);
    const wgs = isGcj ? gcj02ToWgs84Server(lng, lat) : { lng, lat };

    // 1) 高德（有 Key 时优先，国内最准；必须用 GCJ-02）
    if (amapKey) {
      try {
        const amapUrl =
          `https://restapi.amap.com/v3/geocode/regeo?key=${encodeURIComponent(amapKey)}` +
          `&location=${gcj.lng},${gcj.lat}&extensions=all&radius=500&roadlevel=0`;
        const amapRes = await fetch(amapUrl);
        const amapData = await amapRes.json();
        if (String(amapData.status) === "1" && amapData.regeocode) {
          const regeo = amapData.regeocode;
          const addr = regeo.formatted_address;
          let text = Array.isArray(addr) ? addr.join("") : String(addr || "");
          const poi = regeo.pois?.[0];
          if (poi?.name) {
            const base = cleanCnAddress(text);
            text = `${base}${poi.name}`;
          }
          text = cleanCnAddress(text);
          if (text) {
            const ac = regeo.addressComponent || {};
            let city = ac.city;
            if (Array.isArray(city)) city = city.filter(Boolean)[0] || "";
            city = String(city || ac.province || "").trim();
            if (city && !/[市州盟]$/.test(city) && !city.endsWith("地区")) {
              city = `${city}市`;
            }
            return ok(res, {
              address: text,
              city,
              source: "amap",
              lng: gcj.lng,
              lat: gcj.lat,
            });
          }
        }
      } catch (_) {}
    }

    // 2) BigDataCloud（WGS84；无高德 Key 时的粗定位，精度有限）
    try {
      const bdcUrl =
        `https://api.bigdatacloud.net/data/reverse-geocode-client` +
        `?latitude=${wgs.lat}&longitude=${wgs.lng}&localityLanguage=zh`;
      const bdcRes = await fetch(bdcUrl);
      if (bdcRes.ok) {
        const bdc = await bdcRes.json();
        const admin = Array.isArray(bdc.localityInfo?.administrative)
          ? bdc.localityInfo.administrative
              .slice()
              .sort((a, b) => (a.adminLevel || 0) - (b.adminLevel || 0))
              .map((x) => x.name)
              .filter(Boolean)
          : [];
        const parts = uniqAddressParts([
          bdc.principalSubdivision,
          bdc.city,
          bdc.locality,
          bdc.localityInfo?.informative?.[0]?.name,
          ...admin,
        ]);
        const address = parts.join("");
        if (address) {
          return ok(res, {
            address,
            source: "bigdatacloud",
            rough: true,
            lng: wgs.lng,
            lat: wgs.lat,
          });
        }
      }
    } catch (_) {}

    // 3) OpenStreetMap 再兜底（WGS84）
    try {
      const osmUrl =
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2` +
        `&lat=${wgs.lat}&lon=${wgs.lng}&zoom=18&addressdetails=1&accept-language=zh-CN`;
      const osmRes = await fetch(osmUrl, {
        headers: {
          "User-Agent": "YijingClothingApp/1.0 (graduation-project)",
          Accept: "application/json",
        },
      });
      if (osmRes.ok) {
        const osmData = await osmRes.json();
        const a = osmData.address || {};
        const parts = [
          a.state,
          a.city || a.town || a.county,
          a.suburb || a.district || a.city_district,
          a.neighbourhood || a.village,
          a.road || a.pedestrian,
          a.house_number,
        ].filter(Boolean);
        const address = cleanCnAddress(parts.join("") || osmData.display_name || "");
        if (address) {
          return ok(res, { address, source: "osm", lng: wgs.lng, lat: wgs.lat });
        }
      }
    } catch (_) {}

    fail(res, "暂时无法解析地址，请用「地图选点」或手动填写");
  } catch (e) {
    console.error(e);
    fail(res, "地址解析失败，请手动填写");
  }
});

/** IP 粗定位（浏览器拒绝 GPS 时的兜底，精度到城市级） */
app.get("/api/geocode/ip", async (req, res) => {
  try {
    const clientKey = String(req.query.key || req.headers["x-amap-key"] || "").trim();
    const amapKey =
      clientKey ||
      process.env.AMAP_KEY ||
      process.env.AMAP_WEB_KEY ||
      "";
    if (!amapKey) return fail(res, "未配置高德 Key，无法 IP 定位");

    const fwd = String(req.headers["x-forwarded-for"] || "")
      .split(",")[0]
      .trim();
    const ip = String(req.query.ip || fwd || req.socket?.remoteAddress || "").replace(
      /^::ffff:/,
      ""
    );
    // 内网/本机 IP 不传，让高德按出口公网解析
    const isPrivate =
      !ip ||
      ip === "::1" ||
      ip.startsWith("127.") ||
      ip.startsWith("10.") ||
      ip.startsWith("192.168.") ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(ip);

    let url = `https://restapi.amap.com/v3/ip?key=${encodeURIComponent(amapKey)}`;
    if (!isPrivate) url += `&ip=${encodeURIComponent(ip)}`;

    const amapRes = await fetch(url);
    const data = await amapRes.json();
    if (String(data.status) !== "1") {
      return fail(res, data.info || "IP 定位失败");
    }

    let city = String(data.city || "").trim();
    if (Array.isArray(data.city)) city = data.city.filter(Boolean)[0] || "";
    const province = String(data.province || "").trim();
    if (!city || city === "[]") city = province;
    if (city && !/[市州盟]$/.test(city) && !city.endsWith("地区") && city !== "中华人民共和国") {
      city = `${city.replace(/省$/, "")}市`;
    }

    let lng = null;
    let lat = null;
    const rect = String(data.rectangle || "");
    // rectangle: "lng1,lat1;lng2,lat2"
    const m = rect.match(
      /([-\d.]+)\s*,\s*([-\d.]+)\s*;\s*([-\d.]+)\s*,\s*([-\d.]+)/
    );
    if (m) {
      lng = Number(((Number(m[1]) + Number(m[3])) / 2).toFixed(6));
      lat = Number(((Number(m[2]) + Number(m[4])) / 2).toFixed(6));
    }

    if (!city && (lng == null || lat == null)) {
      return fail(res, "无法根据 IP 解析城市，请手动选点");
    }

    ok(res, {
      city: city || "",
      province: province || "",
      address: [province, city].filter(Boolean).join("") || "IP粗定位",
      lng,
      lat,
      rough: true,
      source: "amap-ip",
    });
  } catch (e) {
    console.error(e);
    fail(res, "IP 定位失败");
  }
});

// 地点搜索（代理高德，避免浏览器跨域；用于地图选点跨城搜索）
app.get("/api/geocode/place", async (req, res) => {
  try {
    const keyword = String(req.query.keyword || "").trim();
    if (!keyword) return fail(res, "请输入搜索词");

    const clientKey = String(req.query.key || req.headers["x-amap-key"] || "").trim();
    const amapKey =
      clientKey ||
      process.env.AMAP_KEY ||
      process.env.AMAP_WEB_KEY ||
      "43088168a61b9414266a10324dbdf95e";

    const city = String(req.query.city || "全国").trim() || "全国";
    const amapUrl =
      `https://restapi.amap.com/v3/place/text?key=${encodeURIComponent(amapKey)}` +
      `&keywords=${encodeURIComponent(keyword)}&city=${encodeURIComponent(city)}` +
      `&offset=10&page=1&extensions=base`;
    const amapRes = await fetch(amapUrl);
    const amapData = await amapRes.json();
    if (String(amapData.status) !== "1") {
      return fail(res, amapData.info || "搜索失败，请换关键词");
    }
    const list = (amapData.pois || [])
      .map((p) => {
        const [lng, lat] = String(p.location || "")
          .split(",")
          .map(Number);
        if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
        return {
          name: p.name,
          address: p.address || "",
          city: p.cityname || "",
          district: p.adname || "",
          lng,
          lat,
          label: `${p.name}（${p.cityname || ""}${p.adname || ""}${p.address || ""}）`,
        };
      })
      .filter(Boolean);
    return ok(res, { list });
  } catch (e) {
    console.error(e);
    fail(res, "搜索失败");
  }
});


app.get("/api/profile", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    const [rows] = await pool.query("SELECT * FROM user_profiles WHERE user_id=?", [user.id]);
    ok(res, rows[0] || null);
  } catch (e) {
    fail(res, "获取形象档案失败");
  }
});

/* ---------- AI 搭配（对话问答 + 可点推荐 + 规则兜底） ---------- */
async function loadAiContext(userId, clothesIds = []) {
  let clothesSql = `SELECT c.*, cat.name AS category_name
     FROM clothes c
     LEFT JOIN categories cat ON cat.id=c.category_id
     WHERE c.user_id=?`;
  const clothesParams = [userId];
  if (clothesIds.length) {
    clothesSql += ` AND c.id IN (${clothesIds.map(() => "?").join(",")})`;
    clothesParams.push(...clothesIds);
  }
  clothesSql += " ORDER BY c.id DESC LIMIT 80";
  const [clothes] = await pool.query(clothesSql, clothesParams);

  const [profiles] = await pool.query("SELECT * FROM user_profiles WHERE user_id=? LIMIT 1", [
    userId,
  ]);
  const profile = profiles[0] || null;

  let styleHints = null;
  if (profile) {
    const [[body]] = await pool.query(
      "SELECT recommend, avoid, extra FROM style_rules WHERE rule_type='body' AND rule_key=?",
      [profile.body_shape]
    );
    const [[skin]] = await pool.query(
      "SELECT recommend, avoid, extra FROM style_rules WHERE rule_type='skin' AND rule_key=?",
      [profile.skin_tone]
    );
    styleHints = {
      body: {
        recommend: (body?.recommend || "").split(",").filter(Boolean),
        avoid: (body?.avoid || "").split(",").filter(Boolean),
        tip: body?.extra || "",
      },
      skin: {
        colors: (skin?.recommend || "").split(",").filter(Boolean),
        tip: skin?.extra || "",
      },
    };
  }
  return { clothes, profile, styleHints };
}

let aiChatTablesReady = false;
async function ensureAiChatTables() {
  if (aiChatTablesReady) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ai_chat_sessions (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT,
      user_id INT UNSIGNED NOT NULL,
      title VARCHAR(80) NOT NULL DEFAULT '新的匹配',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_ai_chat_user (user_id, updated_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ai_chat_messages (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT,
      session_id INT UNSIGNED NOT NULL,
      user_id INT UNSIGNED NOT NULL,
      role VARCHAR(20) NOT NULL,
      content TEXT,
      extra_json MEDIUMTEXT,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_ai_chat_session (session_id, id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
  aiChatTablesReady = true;
}

function parseExtra(raw) {
  if (!raw) return null;
  if (typeof raw === "object") return raw;
  try {
    return JSON.parse(raw);
  } catch (_) {
    return null;
  }
}

app.get("/api/ai/occasions", (_req, res) => {
  ok(res, AI_OCCASIONS);
});

app.get("/api/ai/chats", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    await ensureAiChatTables();
    const [rows] = await pool.query(
      `SELECT s.id, s.title, s.created_at, s.updated_at,
              (SELECT content FROM ai_chat_messages m
               WHERE m.session_id=s.id AND m.role='user'
               ORDER BY m.id DESC LIMIT 1) AS preview
       FROM ai_chat_sessions s
       WHERE s.user_id=?
       ORDER BY s.updated_at DESC, s.id DESC
       LIMIT 50`,
      [user.id]
    );
    ok(res, rows);
  } catch (e) {
    console.error(e);
    fail(res, "获取聊天记录失败");
  }
});

app.post("/api/ai/chats", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    await ensureAiChatTables();
    const title = String(req.body?.title || "新的匹配").trim().slice(0, 80) || "新的匹配";
    const [result] = await pool.query(
      "INSERT INTO ai_chat_sessions (user_id, title) VALUES (?, ?)",
      [user.id, title]
    );
    ok(res, { id: result.insertId, title });
  } catch (e) {
    console.error(e);
    fail(res, "创建对话失败");
  }
});

app.get("/api/ai/chats/:id", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    await ensureAiChatTables();
    const id = Number(req.params.id);
    const [sessions] = await pool.query(
      "SELECT id, title, created_at, updated_at FROM ai_chat_sessions WHERE id=? AND user_id=?",
      [id, user.id]
    );
    if (!sessions.length) return fail(res, "对话不存在");
    const [msgs] = await pool.query(
      `SELECT id, role, content, extra_json, created_at
       FROM ai_chat_messages WHERE session_id=? AND user_id=? ORDER BY id ASC`,
      [id, user.id]
    );
    ok(res, {
      ...sessions[0],
      messages: msgs.map((m) => ({
        id: m.id,
        role: m.role,
        content: m.content || "",
        extra: parseExtra(m.extra_json),
        created_at: m.created_at,
      })),
    });
  } catch (e) {
    console.error(e);
    fail(res, "获取对话失败");
  }
});

/** 删除本账号的一场 AI 对话（先消息后会话） */
app.delete("/api/ai/chats/:id", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    await ensureAiChatTables();
    const id = Number(req.params.id);
    if (!id) return fail(res, "对话无效");
    const [sessions] = await pool.query(
      "SELECT id FROM ai_chat_sessions WHERE id=? AND user_id=?",
      [id, user.id]
    );
    if (!sessions.length) return fail(res, "对话不存在");
    await pool.query("DELETE FROM ai_chat_messages WHERE session_id=? AND user_id=?", [
      id,
      user.id,
    ]);
    await pool.query("DELETE FROM ai_chat_sessions WHERE id=? AND user_id=?", [id, user.id]);
    ok(res, { id }, "已删除");
  } catch (e) {
    console.error(e);
    fail(res, "删除对话失败");
  }
});

app.post("/api/ai/chats/:id/messages", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    await ensureAiChatTables();
    const id = Number(req.params.id);
    const [sessions] = await pool.query(
      "SELECT id, title FROM ai_chat_sessions WHERE id=? AND user_id=?",
      [id, user.id]
    );
    if (!sessions.length) return fail(res, "对话不存在");
    const role = ["user", "assistant", "system"].includes(req.body?.role) ? req.body.role : "user";
    const content = String(req.body?.content || "").slice(0, 4000);
    const extra = req.body?.extra ? JSON.stringify(req.body.extra).slice(0, 60000) : null;
    const [result] = await pool.query(
      `INSERT INTO ai_chat_messages (session_id, user_id, role, content, extra_json)
       VALUES (?, ?, ?, ?, ?)`,
      [id, user.id, role, content, extra]
    );
    if (role === "user" && content && (sessions[0].title === "新的匹配" || !sessions[0].title)) {
      const title = content.replace(/^发送衣服：/, "").slice(0, 24);
      await pool.query("UPDATE ai_chat_sessions SET title=? WHERE id=? AND user_id=?", [
        title || "新的匹配",
        id,
        user.id,
      ]);
    } else {
      await pool.query("UPDATE ai_chat_sessions SET updated_at=NOW() WHERE id=? AND user_id=?", [
        id,
        user.id,
      ]);
    }
    ok(res, { id: result.insertId });
  } catch (e) {
    console.error(e);
    fail(res, "保存消息失败");
  }
});

app.get("/api/ai/quick-prompts", (_req, res) => {
  ok(res, AI_QUICK_PROMPTS);
});

app.post("/api/ai/chat", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);

    const message = String(req.body?.message || "").trim().slice(0, 500);
    if (!message) return fail(res, "请输入问题");

    const history = Array.isArray(req.body?.history)
      ? req.body.history
          .slice(-8)
          .map((h) => ({
            role: h?.role === "assistant" ? "assistant" : "user",
            content: String(h?.content || "").slice(0, 800),
          }))
          .filter((h) => h.content)
      : [];

    const lng = Number(req.body?.lng);
    const lat = Number(req.body?.lat);
    const hasGeo = Number.isFinite(lng) && Number.isFinite(lat);
    const userGeo = hasGeo ? { lng, lat } : null;

    const { clothes, profile } = await loadAiContext(user.id);

    let [merchants] = await pool.query(
      `SELECT id, user_id, name, title, category, info, city, address, lng, lat,
              service_radius_km, image_url, sort, status
       FROM merchants WHERE status=1 AND user_id IS NOT NULL
       ORDER BY sort ASC, id ASC
       LIMIT 80`
    );
    if (userGeo) {
      merchants = filterByServiceRadius(merchants, userGeo, (m) => ({
        lng: Number(m.lng),
        lat: Number(m.lat),
        radiusKm: Number(m.service_radius_km || 80),
      }));
    }

    const selectedClothes = Array.isArray(req.body?.clothes)
      ? req.body.clothes.slice(0, 12).map((c) => ({
          name: String(c?.name || "").slice(0, 40),
          color: String(c?.color || "").slice(0, 20),
          category: String(c?.category_name || c?.category || "").slice(0, 20),
        }))
      : [];

    const data = await chatOutfit({
      message,
      history,
      merchants,
      hasGeo,
      wardrobeCount: (clothes || []).length,
      profile,
      selectedClothes,
    });
    ok(res, data, data.mode === "ai" ? "AI 已匹配" : "已回复");
  } catch (e) {
    console.error(e);
    const reply = String(e?.message || "").includes("ECONNREFUSED")
      ? "数据库暂时不可用，先按通用建议回复：描述你的身材、场合和预算，我再帮你找合适的衣橱管家。"
      : "我这边暂时没拿到完整数据，先按通用建议回复：说一下你的场合、预算和城市，我再帮你匹配。";
    ok(res, {
      mode: "chat",
      reply,
      butlers: [],
      recommendations: [],
      quick_replies: ["附近上门整理衣橱", "找形象管理顾问", "通勤穿搭建议"],
      ai_error: e.message || "对话失败",
    }, "已回复");
  }
});

app.post("/api/ai/outfit", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);

    const occasion = String(req.body?.occasion || "").trim();
    const season = String(req.body?.season || "不限").trim();
    const note = String(req.body?.note || "").trim().slice(0, 200);
    const clothesIds = Array.isArray(req.body?.clothes_ids)
      ? req.body.clothes_ids.map(Number).filter(Boolean)
      : [];

    const { clothes, profile, styleHints } = await loadAiContext(user.id, clothesIds);
    const plan = await generateOutfitPlan({
      clothes,
      occasion: occasion || "通勤",
      season,
      note,
      profile,
      styleHints,
    });

    ok(res, plan, plan.mode === "ai" ? "AI 搭配完成" : "搭配方案已生成");
  } catch (e) {
    console.error(e);
    fail(res, e.message || "搭配失败");
  }
});

/* ---------- 穿搭分享 ---------- */
app.get("/api/posts", async (req, res) => {
  try {
    const user = await getUser(req);
    const userId = user?.id || 0;
    // scope: share=普通用户发布 | butler=已升级管家发布 | recommend=赞数多的管家推荐
    const scope = String(req.query.scope || "all");
    const province = String(req.query.province || "").trim();
    const city = String(req.query.city || "").trim();
    const district = String(req.query.district || "").trim();
    const postTypeFilter = String(req.query.post_type || "").trim();
    const userGeo = parseUserGeo(req);
    let where = "1=1";
    let order = "p.created_at DESC";
    let limit = 100;
    const params = [userId, userId, userId];
    const butlerScope = scope === "butler" || scope === "recommend";

    if (scope === "share") {
      where = "IFNULL(u.is_merchant,0)=0";
    } else if (scope === "butler") {
      where = "IFNULL(u.is_merchant,0)=1";
    } else if (scope === "recommend") {
      where = "IFNULL(u.is_merchant,0)=1";
      order = "p.like_count DESC, p.created_at DESC";
      limit = 30;
    }

    where +=
      " AND IFNULL(p.visibility,'public')='public' AND IFNULL(p.review_status,'normal')='normal'";

    if (
      butlerScope &&
      postTypeFilter &&
      postTypeFilter !== "全部" &&
      BUTLER_POST_TYPES.includes(postTypeFilter)
    ) {
      where += " AND p.post_type=?";
      params.push(postTypeFilter);
    }

    // 动态内容优先按「帖子自己的位置」筛；帖子 city 多为「石家庄市」不含省名
    const hasCityFilter =
      city && city !== "不限" && city !== "全部";
    if (province && province !== "不限" && !hasCityFilter) {
      const cities = citiesInProvince(province);
      const pk = `%${province}%`;
      const pk2 = `%${province.replace(/省|市$/, "")}%`;
      if (cities.length) {
        const ph = cities.map(() => "?").join(",");
        where += ` AND (
          IFNULL(p.city,'') IN (${ph})
          OR IFNULL(p.address,'') LIKE ? OR IFNULL(p.city,'') LIKE ?
          OR (
            IFNULL(p.address,'')='' AND IFNULL(p.city,'')=''
            AND (
              IFNULL(m.city,'') IN (${ph})
              OR IFNULL(m.address,'') LIKE ? OR IFNULL(m.city,'') LIKE ?
            )
          )
        )`;
        params.push(...cities, pk, pk2, ...cities, pk, pk2);
      } else {
        where += ` AND (
          IFNULL(p.address,'') LIKE ? OR IFNULL(p.city,'') LIKE ?
          OR (
            IFNULL(p.address,'')='' AND IFNULL(p.city,'')=''
            AND (IFNULL(m.address,'') LIKE ? OR IFNULL(m.city,'') LIKE ?)
          )
        )`;
        params.push(pk, pk2, pk, pk2);
      }
    }
    if (hasCityFilter) {
      const short = city.replace(/市$/, "");
      where += ` AND (
        IFNULL(p.city,'')=? OR IFNULL(p.city,'')=? OR IFNULL(p.address,'') LIKE ?
        OR (
          IFNULL(p.city,'')='' AND IFNULL(p.address,'')=''
          AND (IFNULL(m.city,'')=? OR IFNULL(m.city,'')=? OR IFNULL(m.address,'') LIKE ?)
        )
      )`;
      params.push(city, short, `%${short}%`, city, short, `%${short}%`);
    }
    if (district && district !== "不限") {
      where += ` AND (
        IFNULL(p.address,'') LIKE ?
        OR (IFNULL(p.address,'')='' AND IFNULL(m.address,'') LIKE ?)
      )`;
      params.push(`%${district}%`, `%${district}%`);
    }

    let [rows] = await pool.query(
      `SELECT p.*, u.nickname, u.avatar, u.is_merchant,
        m.id AS merchant_id,
        m.city AS merchant_city, m.address AS merchant_address,
        m.lng AS merchant_lng, m.lat AS merchant_lat,
        m.service_radius_km AS merchant_radius_km,
        m.image_url AS merchant_image,
        EXISTS(SELECT 1 FROM post_likes pl WHERE pl.post_id=p.id AND pl.user_id=?) AS liked,
        EXISTS(SELECT 1 FROM post_favorites pf WHERE pf.post_id=p.id AND pf.user_id=?) AS favorited,
        EXISTS(SELECT 1 FROM follows f WHERE f.follower_id=? AND f.following_id=p.user_id) AS followed,
        (SELECT COUNT(*) FROM post_comments pc WHERE pc.post_id=p.id) AS comment_count
       FROM posts p
       JOIN users u ON u.id=p.user_id
       LEFT JOIN merchants m ON m.user_id=p.user_id AND m.status=1
       WHERE ${where}
       ORDER BY ${order}
       LIMIT ${limit}`,
      params
    );

    const hasRegion =
      (province && province !== "不限") ||
      hasCityFilter ||
      (district && district !== "不限");

    // 二次校验：用省市归属表，避免「河北省」字面匹配不到「石家庄市」
    if (hasRegion) {
      rows = rows.filter((row) => {
        const postCity = String(row.city || "").trim();
        const postAddr = String(row.address || "").trim();
        const mCity = String(row.merchant_city || "").trim();
        const mAddr = String(row.merchant_address || "").trim();
        const useMerchant = !postCity && !postAddr;
        return locationMatchesRegion(useMerchant ? mCity : postCity, useMerchant ? mAddr : postAddr, {
          province,
          city,
          district,
        });
      });
    }

    // 省市区都「不限」时，才按定位+服务半径
    // 优先用「帖子自己的坐标」：管家后来改名片城市时，不该把旧帖算到新城市去
    if (userGeo && butlerScope && !hasRegion) {
      rows = filterByServiceRadius(rows, userGeo, (p) => {
        const postLng = Number(p.lng);
        const postLat = Number(p.lat);
        const hasPost =
          Number.isFinite(postLng) &&
          Number.isFinite(postLat) &&
          !(postLng === 0 && postLat === 0);
        return {
          lng: hasPost ? postLng : Number(p.merchant_lng),
          lat: hasPost ? postLat : Number(p.merchant_lat),
          radiusKm: Number(p.merchant_radius_km || 80),
        };
      });
    }
    ok(res, rows.map((r) => ({
      ...r,
      address: r.address || "",
      merchant_address: r.merchant_address || "",
    })));
  } catch (e) {
    console.error(e);
    fail(res, "获取分享失败");
  }
});

app.get("/api/posts/cities", async (req, res) => {
  try {
    const scope = String(req.query.scope || "butler");
    let where = "IFNULL(p.city,'')<>''";
    if (scope === "butler") where += " AND IFNULL(u.is_merchant,0)=1";
    else if (scope === "share") where += " AND IFNULL(u.is_merchant,0)=0";
    where +=
      " AND IFNULL(p.visibility,'public')='public' AND IFNULL(p.review_status,'normal')='normal'";
    const [rows] = await pool.query(
      `SELECT p.city, COUNT(*) AS c
       FROM posts p
       JOIN users u ON u.id=p.user_id
       WHERE ${where}
       GROUP BY p.city
       ORDER BY c DESC, p.city ASC`
    );
    ok(res, rows.map((r) => r.city).filter(Boolean));
  } catch (e) {
    fail(res, "获取地区失败");
  }
});

app.post("/api/follow/:id", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    const targetId = Number(req.params.id);
    if (!targetId || targetId === user.id) return fail(res, "不能关注自己");

    const [exist] = await pool.query(
      "SELECT id FROM follows WHERE follower_id=? AND following_id=?",
      [user.id, targetId]
    );
    if (exist.length) {
      await pool.query("DELETE FROM follows WHERE follower_id=? AND following_id=?", [
        user.id,
        targetId,
      ]);
      return ok(res, { followed: false }, "已取消关注");
    }
    await pool.query("INSERT INTO follows (follower_id, following_id) VALUES (?, ?)", [
      user.id,
      targetId,
    ]);
    ok(res, { followed: true }, "关注成功");
  } catch (e) {
    fail(res, "关注失败");
  }
});

/** 用户 / 管家主页资料 */
app.get("/api/users/:id/profile", async (req, res) => {
  try {
    const me = await getUser(req);
    if (!me) return fail(res, "请先登录", 401);
    const uid = Number(req.params.id);
    if (!uid) return fail(res, "用户无效");

    const [users] = await pool.query(
      `SELECT id, nickname, avatar, signature, location, is_merchant, is_admin, created_at
       FROM users WHERE id=? AND status=1`,
      [uid]
    );
    if (!users.length) return fail(res, "用户不存在");
    const u = users[0];

    const [[fans]] = await pool.query(
      "SELECT COUNT(*) AS c FROM follows WHERE following_id=?",
      [uid]
    );
    const [[following]] = await pool.query(
      "SELECT COUNT(*) AS c FROM follows WHERE follower_id=?",
      [uid]
    );
    const [[likes]] = await pool.query(
      "SELECT COALESCE(SUM(like_count),0) AS c FROM posts WHERE user_id=?",
      [uid]
    );
    const [[posts]] = await pool.query(
      "SELECT COUNT(*) AS c FROM posts WHERE user_id=?",
      [uid]
    );

    let followed = false;
    if (me.id !== uid) {
      const [f] = await pool.query(
        "SELECT id FROM follows WHERE follower_id=? AND following_id=? LIMIT 1",
        [me.id, uid]
      );
      followed = f.length > 0;
    }

    let merchant = null;
    if (Number(u.is_merchant) === 1) {
      const [mrows] = await pool.query(
        `SELECT id, name, title, category, info, city, address, lng, lat,
                service_radius_km, image_url, status
         FROM merchants WHERE user_id=? AND status=1 LIMIT 1`,
        [uid]
      );
      merchant = mrows[0] || null;
    }

    ok(res, {
      ...u,
      fans_count: Number(fans.c) || 0,
      following_count: Number(following.c) || 0,
      total_likes: Number(likes.c) || 0,
      posts_count: Number(posts.c) || 0,
      followed,
      merchant,
      is_self: me.id === uid,
    });
  } catch (e) {
    console.error(e);
    fail(res, "获取主页失败");
  }
});

/** 某用户内容：scope=butler|share|liked|favorited|all */
app.get("/api/users/:id/posts", async (req, res) => {
  try {
    const me = await getUser(req);
    if (!me) return fail(res, "请先登录", 401);
    const uid = Number(req.params.id);
    if (!uid) return fail(res, "用户无效");
    const scope = String(req.query.scope || "all");
    const isSelf = Number(me.id) === Number(uid);
    const publicOnly =
      " IFNULL(p.visibility,'public')='public' AND IFNULL(p.review_status,'normal')='normal'";

    const selectCols = `p.*, u.nickname, u.avatar, u.is_merchant,
        m.id AS merchant_id,
        EXISTS(SELECT 1 FROM post_likes pl2 WHERE pl2.post_id=p.id AND pl2.user_id=?) AS liked,
        EXISTS(SELECT 1 FROM post_favorites pf2 WHERE pf2.post_id=p.id AND pf2.user_id=?) AS favorited,
        (SELECT COUNT(*) FROM post_comments pc WHERE pc.post_id=p.id) AS comment_count`;

    if (scope === "liked") {
      const [rows] = await pool.query(
        `SELECT ${selectCols}
         FROM post_likes pl
         JOIN posts p ON p.id=pl.post_id
         JOIN users u ON u.id=p.user_id
         LEFT JOIN merchants m ON m.user_id=p.user_id AND m.status=1
         WHERE pl.user_id=? AND ${publicOnly}
         ORDER BY pl.id DESC
         LIMIT 100`,
        [me.id, me.id, uid]
      );
      return ok(res, rows);
    }

    if (scope === "favorited") {
      const [rows] = await pool.query(
        `SELECT ${selectCols}
         FROM post_favorites pf
         JOIN posts p ON p.id=pf.post_id
         JOIN users u ON u.id=p.user_id
         LEFT JOIN merchants m ON m.user_id=p.user_id AND m.status=1
         WHERE pf.user_id=? AND ${publicOnly}
         ORDER BY pf.id DESC
         LIMIT 100`,
        [me.id, me.id, uid]
      );
      return ok(res, rows);
    }

    let where = "p.user_id=?";
    if (!isSelf) where += ` AND ${publicOnly}`;
    const params = [me.id, me.id, uid];
    if (scope === "butler") {
      where += " AND (IFNULL(p.city,'')<>'' OR IFNULL(p.address,'')<>'')";
    } else if (scope === "share") {
      where += " AND IFNULL(p.city,'')='' AND IFNULL(p.address,'')=''";
    }

    const [rows] = await pool.query(
      `SELECT ${selectCols}
       FROM posts p
       JOIN users u ON u.id=p.user_id
       LEFT JOIN merchants m ON m.user_id=p.user_id AND m.status=1
       WHERE ${where}
       ORDER BY p.created_at DESC
       LIMIT 100`,
      params
    );
    ok(res, rows);
  } catch (e) {
    console.error(e);
    fail(res, "获取动态失败");
  }
});

/** 用户/管家主页 */
app.get("/api/users/:id/profile", async (req, res) => {
  try {
    const me = await getUser(req);
    if (!me) return fail(res, "请先登录", 401);
    const targetId = Number(req.params.id);
    if (!targetId) return fail(res, "用户不存在");

    const [users] = await pool.query(
      `SELECT id, nickname, avatar, signature, location, is_merchant, is_admin, created_at
       FROM users WHERE id=? AND status=1`,
      [targetId]
    );
    if (!users.length) return fail(res, "用户不存在");
    const u = users[0];

    const [[fans]] = await pool.query(
      "SELECT COUNT(*) AS c FROM follows WHERE following_id=?",
      [targetId]
    );
    const [[following]] = await pool.query(
      "SELECT COUNT(*) AS c FROM follows WHERE follower_id=?",
      [targetId]
    );
    const [[likes]] = await pool.query(
      "SELECT COALESCE(SUM(like_count),0) AS c FROM posts WHERE user_id=?",
      [targetId]
    );
    const [[posts]] = await pool.query(
      "SELECT COUNT(*) AS c FROM posts WHERE user_id=?",
      [targetId]
    );
    const [followedRows] = await pool.query(
      "SELECT id FROM follows WHERE follower_id=? AND following_id=? LIMIT 1",
      [me.id, targetId]
    );

    let merchant = null;
    if (Number(u.is_merchant) === 1) {
      const [mrows] = await pool.query(
        `SELECT id, name, title, category, info, city, address, image_url, service_radius_km, status
         FROM merchants WHERE user_id=? AND status=1 LIMIT 1`,
        [targetId]
      );
      merchant = mrows[0] || null;
    }

    ok(res, {
      ...u,
      fans_count: Number(fans.c || 0),
      following_count: Number(following.c || 0),
      likes_total: Number(likes.c || 0),
      posts_count: Number(posts.c || 0),
      followed: followedRows.length > 0,
      is_self: me.id === targetId,
      merchant,
    });
  } catch (e) {
    console.error(e);
    fail(res, "获取主页失败");
  }
});

/* 同上 users/:id/posts（含 liked/favorited）已在上方注册，此处不再重复 */
app.post("/api/butler", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    const { appoint_date, remark } = req.body || {};
    const [result] = await pool.query(
      `INSERT INTO butler_appointments (user_id, service_type, appoint_date, remark)
       VALUES (?, '隔夜预约上门管家', ?, ?)`,
      [user.id, appoint_date || null, remark || ""]
    );
    ok(res, { id: result.insertId }, "预约已提交");
  } catch (e) {
    fail(res, "预约失败");
  }
});

app.get("/api/butler", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    const [rows] = await pool.query(
      "SELECT * FROM butler_appointments WHERE user_id=? ORDER BY id DESC LIMIT 20",
      [user.id]
    );
    ok(res, rows);
  } catch (e) {
    fail(res, "获取预约失败");
  }
});

app.post("/api/posts", upload.single("media"), async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);

    const content = (req.body.content || "").trim();
    const city = String(req.body.city || "").trim();
    const address = String(req.body.address || "").trim();
    const lng =
      req.body.lng != null && req.body.lng !== "" ? Number(req.body.lng) : null;
    const lat =
      req.body.lat != null && req.body.lat !== "" ? Number(req.body.lat) : null;
    const visibility =
      String(req.body.visibility || "public").trim() === "private"
        ? "private"
        : "public";

    // 文字或图片/视频二选一即可（朋友圈、管家都支持纯文字）
    let mediaType = "text";
    let mediaUrl = "";
    if (req.file) {
      const mime = req.file.mimetype || "";
      mediaType = mime.startsWith("video/") ? "video" : "image";
      mediaUrl = `/uploads/${req.file.filename}`;
    }
    if (!content && !mediaUrl) {
      return fail(res, "请填写文字，或上传图片/视频");
    }

    // 管家发「管家页」必须带位置；发朋友圈（channel=share）可不带
    const channel = String(req.body.channel || "").trim();
    const asMoments = channel === "share";
    if (Number(user.is_merchant) === 1 && !asMoments && (!city || !address)) {
      return fail(res, "请先选择服务地区和具体位置");
    }

    const needType = Number(user.is_merchant) === 1 && !asMoments;
    const postType = normalizePostType(req.body.post_type, { required: needType });
    if (needType && postType == null) {
      return fail(res, "请选择发布类型：收纳 / 形象管理");
    }

    const [result] = await pool.query(
      `INSERT INTO posts (user_id, content, post_type, city, address, lng, lat, media_type, media_url, visibility)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        user.id,
        content,
        postType || "",
        city,
        address,
        lng,
        lat,
        mediaType,
        mediaUrl,
        visibility,
      ]
    );

    // 同步更新管家名片上的服务地区（方便上门预约按城筛选）
    if (Number(user.is_merchant) === 1 && city && address) {
      await pool.query(
        `UPDATE merchants
         SET city=?, address=?, lng=COALESCE(?, lng), lat=COALESCE(?, lat)
         WHERE user_id=? AND status=1`,
        [city, address, lng, lat, user.id]
      );
    }

    ok(
      res,
      {
        id: result.insertId,
        user_id: user.id,
        content,
        city,
        address,
        lng,
        lat,
        media_type: mediaType,
        media_url: mediaUrl,
        post_type: postType || "",
        visibility,
        like_count: 0,
        favorite_count: 0,
        nickname: user.nickname,
      },
      "发布成功"
    );
  } catch (e) {
    console.error(e);
    if (e.code === "ER_BAD_FIELD_ERROR") {
      return fail(res, "请先执行数据库迁移（post_type / text）");
    }
    if (
      e.code === "ER_TRUNCATED_WRONG_VALUE_FOR_FIELD" ||
      e.code === "WARN_DATA_TRUNCATED" ||
      String(e.message || "").includes("media_type")
    ) {
      return fail(res, "请先执行 migrate-post-text.js 以支持纯文字发布");
    }
    fail(res, e.message || "发布失败");
  }
});

app.put("/api/posts/:id", upload.single("media"), async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    const postId = Number(req.params.id);
    const [rows] = await pool.query("SELECT * FROM posts WHERE id=? LIMIT 1", [postId]);
    if (!rows.length) return fail(res, "内容不存在");
    const post = rows[0];
    if (Number(post.user_id) !== Number(user.id)) return fail(res, "只能编辑自己的内容", 403);
    if (String(post.review_status || "normal") === "taken_down") {
      return fail(res, "内容已下架，不能编辑再发布", 403);
    }
    const visibility =
      req.body.visibility != null
        ? String(req.body.visibility).trim() === "private"
          ? "private"
          : "public"
        : String(post.visibility || "public") === "private"
        ? "private"
        : "public";

    const content =
      req.body.content != null ? String(req.body.content).trim() : post.content;
    const channel = String(req.body.channel || "").trim();
    const asMoments = channel === "share";
    let city = req.body.city != null ? String(req.body.city).trim() : post.city || "";
    let address =
      req.body.address != null ? String(req.body.address).trim() : post.address || "";
    let lng =
      req.body.lng != null && req.body.lng !== ""
        ? Number(req.body.lng)
        : post.lng;
    let lat =
      req.body.lat != null && req.body.lat !== ""
        ? Number(req.body.lat)
        : post.lat;

    if (asMoments) {
      city = "";
      address = "";
      lng = null;
      lat = null;
    } else if (Number(user.is_merchant) === 1 && (!city || !address)) {
      return fail(res, "请先选择服务地区和具体位置");
    }

    const needType = Number(user.is_merchant) === 1 && !asMoments;
    let postType = post.post_type || "";
    if (req.body.post_type != null) {
      const next = normalizePostType(req.body.post_type, { required: needType });
      if (needType && next == null) {
        return fail(res, "请选择发布类型：收纳 / 形象管理");
      }
      postType = asMoments ? "" : next || "";
    } else if (needType && !normalizePostType(postType, { required: true })) {
      return fail(res, "请选择发布类型：收纳 / 形象管理");
    }
    if (asMoments) postType = "";

    let mediaType = post.media_type;
    let mediaUrl = post.media_url;
    if (req.file) {
      const mime = req.file.mimetype || "";
      mediaType = mime.startsWith("video/") ? "video" : "image";
      mediaUrl = `/uploads/${req.file.filename}`;
    }

    await pool.query(
      `UPDATE posts
       SET content=?, post_type=?, city=?, address=?, lng=?, lat=?, media_type=?, media_url=?, visibility=?
       WHERE id=? AND user_id=?`,
      [
        content,
        postType,
        city,
        address,
        lng,
        lat,
        mediaType,
        mediaUrl,
        visibility,
        postId,
        user.id,
      ]
    );

    if (Number(user.is_merchant) === 1 && city && address) {
      await pool.query(
        `UPDATE merchants
         SET city=?, address=?, lng=COALESCE(?, lng), lat=COALESCE(?, lat)
         WHERE user_id=? AND status=1`,
        [city, address, lng, lat, user.id]
      );
    }

    ok(
      res,
      {
        id: postId,
        content,
        post_type: postType,
        city,
        address,
        lng,
        lat,
        media_type: mediaType,
        media_url: mediaUrl,
        visibility,
      },
      "已更新"
    );
  } catch (e) {
    console.error(e);
    if (e.code === "ER_BAD_FIELD_ERROR") {
      return fail(res, "请先执行 migrate-post-type.js 迁移");
    }
    fail(res, "更新失败");
  }
});

app.post("/api/posts/:id/visibility", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    const postId = Number(req.params.id);
    const [rows] = await pool.query(
      "SELECT user_id, visibility, review_status FROM posts WHERE id=? LIMIT 1",
      [postId]
    );
    if (!rows.length) return fail(res, "内容不存在");
    if (Number(rows[0].user_id) !== Number(user.id)) return fail(res, "只能设置自己的内容", 403);
    if (String(rows[0].review_status || "normal") === "taken_down") {
      return fail(res, "内容已下架，不能修改", 403);
    }
    const visibility =
      String(req.body?.visibility || "public").trim() === "private"
        ? "private"
        : "public";
    await pool.query("UPDATE posts SET visibility=? WHERE id=?", [visibility, postId]);
    ok(res, { id: postId, visibility }, visibility === "private" ? "已设为仅自己可见" : "已设为公开");
  } catch (e) {
    console.error(e);
    fail(res, "设置失败");
  }
});

app.delete("/api/posts/:id", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    const postId = Number(req.params.id);
    const [rows] = await pool.query("SELECT id, user_id FROM posts WHERE id=? LIMIT 1", [
      postId,
    ]);
    if (!rows.length) return fail(res, "内容不存在");
    if (Number(rows[0].user_id) !== Number(user.id)) {
      return fail(res, "只能删除自己的内容", 403);
    }
    await deletePostCascade(postId);
    ok(res, { id: postId }, "已删除");
  } catch (e) {
    console.error(e);
    fail(res, "删除失败");
  }
});

app.post("/api/posts/:id/like", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    const postId = Number(req.params.id);
    const [exist] = await pool.query(
      "SELECT id FROM post_likes WHERE post_id=? AND user_id=?",
      [postId, user.id]
    );

    if (exist.length) {
      await pool.query("DELETE FROM post_likes WHERE post_id=? AND user_id=?", [postId, user.id]);
      await pool.query(
        "UPDATE posts SET like_count=GREATEST(like_count-1,0) WHERE id=?",
        [postId]
      );
      return ok(res, { liked: false }, "已取消点赞");
    }

    const [posts] = await pool.query("SELECT user_id, content FROM posts WHERE id=?", [postId]);
    if (!posts.length) return fail(res, "内容不存在");

    await pool.query("INSERT INTO post_likes (post_id, user_id) VALUES (?, ?)", [postId, user.id]);
    await pool.query("UPDATE posts SET like_count=like_count+1 WHERE id=?", [postId]);
    await createNotification({
      userId: posts[0].user_id,
      actorId: user.id,
      type: "like",
      postId,
      content: `赞了你的作品`,
    });
    ok(res, { liked: true }, "点赞成功");
  } catch (e) {
    fail(res, "点赞失败");
  }
});

app.get("/api/posts/:id", async (req, res) => {
  try {
    const user = await getUser(req);
    const userId = user?.id || 0;
    const postId = Number(req.params.id);
    const [rows] = await pool.query(
      `SELECT p.*, u.nickname, u.avatar, u.is_merchant,
        m.id AS merchant_id,
        m.city AS merchant_city, m.address AS merchant_address,
        m.image_url AS merchant_image,
        EXISTS(SELECT 1 FROM post_likes pl WHERE pl.post_id=p.id AND pl.user_id=?) AS liked,
        EXISTS(SELECT 1 FROM post_favorites pf WHERE pf.post_id=p.id AND pf.user_id=?) AS favorited,
        EXISTS(SELECT 1 FROM follows f WHERE f.follower_id=? AND f.following_id=p.user_id) AS followed,
        (SELECT COUNT(*) FROM post_comments pc WHERE pc.post_id=p.id) AS comment_count
       FROM posts p
       JOIN users u ON u.id=p.user_id
       LEFT JOIN merchants m ON m.user_id=p.user_id AND m.status=1
       WHERE p.id=?
       LIMIT 1`,
      [userId, userId, userId, postId]
    );
    if (!rows.length) return fail(res, "内容不存在");
    const post = rows[0];
    if (Number(user?.id || 0) !== Number(post.user_id) && !isPostPublic(post)) {
      return fail(res, "内容不可见");
    }
    ok(res, rows[0]);
  } catch (e) {
    console.error(e);
    fail(res, "获取内容失败");
  }
});

app.get("/api/posts/:id/comments", async (req, res) => {
  try {
    const postId = Number(req.params.id);
    const [rows] = await pool.query(
      `SELECT c.*, u.nickname, u.avatar,
        (c.user_id = p.user_id) AS is_author,
        ru.nickname AS reply_to_nickname
       FROM post_comments c
       JOIN users u ON u.id=c.user_id
       JOIN posts p ON p.id=c.post_id
       LEFT JOIN users ru ON ru.id=c.reply_to_user_id
       WHERE c.post_id=?
       ORDER BY c.id ASC
       LIMIT 300`,
      [postId]
    );
    ok(res, rows);
  } catch (e) {
    // 兼容未跑迁移：无 parent_id / reply_to 字段时降级
    if (e.code === "ER_BAD_FIELD_ERROR") {
      try {
        const postId = Number(req.params.id);
        const [rows] = await pool.query(
          `SELECT c.*, u.nickname, u.avatar,
            (c.user_id = p.user_id) AS is_author
           FROM post_comments c
           JOIN users u ON u.id=c.user_id
           JOIN posts p ON p.id=c.post_id
           WHERE c.post_id=?
           ORDER BY c.id ASC
           LIMIT 200`,
          [postId]
        );
        return ok(res, rows);
      } catch (e2) {
        console.error(e2);
        return fail(res, "获取评论失败");
      }
    }
    console.error(e);
    fail(res, "获取评论失败");
  }
});

app.post("/api/posts/:id/comments", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    const postId = Number(req.params.id);
    const content = String(req.body?.content || "").trim();
    if (!content) return fail(res, "请输入评论内容");
    if (content.length > 500) return fail(res, "评论最多 500 字");

    const [posts] = await pool.query("SELECT id, user_id FROM posts WHERE id=?", [postId]);
    if (!posts.length) return fail(res, "内容不存在");

    let parentId = Number(req.body?.parent_id || 0) || null;
    let replyToUserId = null;
    if (parentId) {
      const [parents] = await pool.query(
        "SELECT id, user_id, parent_id FROM post_comments WHERE id=? AND post_id=? LIMIT 1",
        [parentId, postId]
      );
      if (!parents.length) return fail(res, "要回复的评论不存在");
      // 统一挂到一级评论下，避免无限嵌套
      if (parents[0].parent_id) parentId = Number(parents[0].parent_id);
      replyToUserId = Number(parents[0].user_id);
    }

    let result;
    try {
      [result] = await pool.query(
        `INSERT INTO post_comments (post_id, user_id, parent_id, reply_to_user_id, content)
         VALUES (?, ?, ?, ?, ?)`,
        [postId, user.id, parentId, replyToUserId, content]
      );
    } catch (e) {
      if (e.code !== "ER_BAD_FIELD_ERROR") throw e;
      [result] = await pool.query(
        "INSERT INTO post_comments (post_id, user_id, content) VALUES (?, ?, ?)",
        [postId, user.id, content]
      );
      parentId = null;
      replyToUserId = null;
    }

    const commentId = result.insertId;
    const snippet = content.length > 40 ? `${content.slice(0, 40)}…` : content;

    // 通知作品作者
    await createNotification({
      userId: posts[0].user_id,
      actorId: user.id,
      type: parentId ? "reply" : "comment",
      postId,
      commentId,
      content: parentId ? `回复了你的作品：${snippet}` : `评论了你的作品：${snippet}`,
    });
    // 通知被回复的人（如果不是作者本人）
    if (replyToUserId && Number(replyToUserId) !== Number(posts[0].user_id)) {
      await createNotification({
        userId: replyToUserId,
        actorId: user.id,
        type: "reply",
        postId,
        commentId,
        content: `回复了你：${snippet}`,
      });
    }

    ok(
      res,
      {
        id: commentId,
        post_id: postId,
        user_id: user.id,
        parent_id: parentId,
        reply_to_user_id: replyToUserId,
        content,
        nickname: user.nickname,
        avatar: user.avatar,
        created_at: new Date(),
      },
      "评论成功"
    );
  } catch (e) {
    console.error(e);
    fail(res, "评论失败");
  }
});

/** 楼主可删本帖任意评论；评论者可删自己的评论（删一级时带下属回复） */
app.delete("/api/posts/:id/comments/:cid", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    const postId = Number(req.params.id);
    const commentId = Number(req.params.cid);
    if (!postId || !commentId) return fail(res, "参数错误");

    const [posts] = await pool.query("SELECT id, user_id FROM posts WHERE id=?", [
      postId,
    ]);
    if (!posts.length) return fail(res, "内容不存在");

    const [rows] = await pool.query(
      "SELECT id, user_id FROM post_comments WHERE id=? AND post_id=? LIMIT 1",
      [commentId, postId]
    );
    if (!rows.length) return fail(res, "评论不存在");

    const isPostOwner = Number(posts[0].user_id) === Number(user.id);
    const isCommentAuthor = Number(rows[0].user_id) === Number(user.id);
    if (!isPostOwner && !isCommentAuthor) {
      return fail(res, "只能删除自己的评论，或楼主管理本帖评论", 403);
    }

    // 删一级时一并删下属回复
    try {
      await pool.query(
        "DELETE FROM post_comments WHERE post_id=? AND (id=? OR parent_id=?)",
        [postId, commentId, commentId]
      );
    } catch (e) {
      if (e.code !== "ER_BAD_FIELD_ERROR") throw e;
      await pool.query("DELETE FROM post_comments WHERE id=? AND post_id=?", [
        commentId,
        postId,
      ]);
    }
    ok(res, { id: commentId }, "已删除评论");
  } catch (e) {
    console.error(e);
    fail(res, e.message || "删除评论失败");
  }
});

app.post("/api/posts/:id/favorite", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    const postId = Number(req.params.id);
    const [exist] = await pool.query(
      "SELECT id FROM post_favorites WHERE post_id=? AND user_id=?",
      [postId, user.id]
    );

    if (exist.length) {
      await pool.query("DELETE FROM post_favorites WHERE post_id=? AND user_id=?", [
        postId,
        user.id,
      ]);
      await pool.query(
        "UPDATE posts SET favorite_count=GREATEST(favorite_count-1,0) WHERE id=?",
        [postId]
      );
      return ok(res, { favorited: false }, "已取消收藏");
    }

    const [posts] = await pool.query("SELECT user_id FROM posts WHERE id=?", [postId]);
    if (!posts.length) return fail(res, "内容不存在");

    await pool.query("INSERT INTO post_favorites (post_id, user_id) VALUES (?, ?)", [
      postId,
      user.id,
    ]);
    await pool.query("UPDATE posts SET favorite_count=favorite_count+1 WHERE id=?", [postId]);
    await createNotification({
      userId: posts[0].user_id,
      actorId: user.id,
      type: "favorite",
      postId,
      content: "收藏了你的作品",
    });
    ok(res, { favorited: true }, "收藏成功");
  } catch (e) {
    fail(res, "收藏失败");
  }
});

/** 清掉演员/帖子已删的幽灵通知，避免角标有数列表为空 */
async function purgeOrphanNotifications(userId) {
  try {
    await pool.query(
      `DELETE n FROM notifications n
       LEFT JOIN users u ON u.id = n.actor_id
       WHERE n.user_id=? AND u.id IS NULL`,
      [userId]
    );
    await pool.query(
      `DELETE n FROM notifications n
       LEFT JOIN posts p ON p.id = n.post_id
       WHERE n.user_id=? AND n.post_id IS NOT NULL AND p.id IS NULL`,
      [userId]
    );
  } catch (e) {
    if (e.code !== "ER_NO_SUCH_TABLE") throw e;
  }
}

/* ---------- 互动通知（类抖音） ---------- */
app.get("/api/notifications", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    await purgeOrphanNotifications(user.id);
    const [rows] = await pool.query(
      `SELECT n.*,
              IFNULL(u.nickname, '用户') AS actor_name,
              u.avatar AS actor_avatar,
              p.media_url AS post_cover, p.media_type AS post_media_type,
              LEFT(IFNULL(p.content,''), 40) AS post_excerpt
       FROM notifications n
       LEFT JOIN users u ON u.id=n.actor_id
       LEFT JOIN posts p ON p.id=n.post_id
       WHERE n.user_id=?
       ORDER BY n.id DESC
       LIMIT 100`,
      [user.id]
    );
    ok(res, rows);
  } catch (e) {
    if (e.code === "ER_NO_SUCH_TABLE") return ok(res, []);
    console.error(e);
    fail(res, "获取通知失败");
  }
});

app.get("/api/notifications/unread-count", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    await purgeOrphanNotifications(user.id);
    const [rows] = await pool.query(
      `SELECT COUNT(*) AS count FROM notifications n
       INNER JOIN users u ON u.id=n.actor_id
       WHERE n.user_id=? AND n.is_read=0`,
      [user.id]
    );
    ok(res, { count: Number(rows[0]?.count || 0) });
  } catch (e) {
    if (e.code === "ER_NO_SUCH_TABLE") return ok(res, { count: 0 });
    fail(res, "获取未读失败");
  }
});

app.post("/api/notifications/read", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    await purgeOrphanNotifications(user.id);
    const ids = Array.isArray(req.body?.ids)
      ? req.body.ids.map(Number).filter((n) => n > 0)
      : [];
    if (ids.length) {
      await pool.query(
        `UPDATE notifications SET is_read=1
         WHERE user_id=? AND id IN (${ids.map(() => "?").join(",")})`,
        [user.id, ...ids]
      );
    } else {
      await pool.query("UPDATE notifications SET is_read=1 WHERE user_id=? AND is_read=0", [
        user.id,
      ]);
    }
    ok(res, { ok: true }, "已读");
  } catch (e) {
    if (e.code === "ER_NO_SUCH_TABLE") return ok(res, { ok: true });
    fail(res, "标记已读失败");
  }
});

/* ---------- 聊天 ---------- */
app.get("/api/users", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    const [rows] = await pool.query(
      "SELECT id, nickname, avatar, account FROM users WHERE id<>? AND status=1 ORDER BY id DESC LIMIT 50",
      [user.id]
    );
    ok(res, rows);
  } catch (e) {
    fail(res, "获取用户列表失败");
  }
});

app.post("/api/presence/ping", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    markUserOnline(user.id);
    await ensureButlerOnlineColumn();
    await pool.query("UPDATE merchants SET is_online=1 WHERE user_id=? AND status=1", [user.id]);
    ok(res, { online: true });
  } catch (e) {
    console.warn("[presence] ping skipped:", e.message || e);
    ok(res, { online: true });
  }
});

app.get("/api/conversations", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    const [rows] = await pool.query(
      `SELECT c.*,
        CASE WHEN c.user_a=? THEN ub.nickname ELSE ua.nickname END AS peer_name,
        CASE WHEN c.user_a=? THEN ub.id ELSE ua.id END AS peer_id,
        CASE WHEN c.user_a=? THEN ub.avatar ELSE ua.avatar END AS peer_avatar,
        CASE WHEN c.merchant_id IS NOT NULL THEN 1 ELSE 0 END AS is_butler_chat,
        (SELECT content FROM messages m WHERE m.conversation_id=c.id ORDER BY id DESC LIMIT 1) AS last_message,
        (SELECT COUNT(*) FROM messages m
          WHERE m.conversation_id=c.id AND m.sender_id<>? AND IFNULL(m.is_read,0)=0) AS unread_count
       FROM conversations c
       JOIN users ua ON ua.id=c.user_a
       JOIN users ub ON ub.id=c.user_b
       WHERE (c.user_a=? OR c.user_b=?)
         AND NOT EXISTS (
           SELECT 1 FROM conversation_hides h
           WHERE h.conversation_id=c.id AND h.user_id=?
         )
       ORDER BY c.updated_at DESC`,
      [user.id, user.id, user.id, user.id, user.id, user.id, user.id]
    );
    ok(res, rows.map((r) => ({ ...r, peer_is_online: isUserOnline(r.peer_id) ? 1 : 0 })));
  } catch (e) {
    fail(res, "获取会话失败");
  }
});

// 未读消息总数（角标用）
app.get("/api/conversations/unread-total", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    const [rows] = await pool.query(
      `SELECT COUNT(*) AS count
       FROM messages m
       JOIN conversations c ON c.id=m.conversation_id
       WHERE (c.user_a=? OR c.user_b=?)
         AND m.sender_id<>?
         AND IFNULL(m.is_read,0)=0`,
      [user.id, user.id, user.id]
    );
    let notify = 0;
    try {
      await purgeOrphanNotifications(user.id);
      const [nrows] = await pool.query(
        `SELECT COUNT(*) AS count FROM notifications n
         INNER JOIN users u ON u.id=n.actor_id
         WHERE n.user_id=? AND n.is_read=0`,
        [user.id]
      );
      notify = Number(nrows[0]?.count || 0);
    } catch (e) {
      if (e.code !== "ER_NO_SUCH_TABLE") throw e;
    }
    ok(res, {
      count: Number(rows[0]?.count || 0) + notify,
      chat: Number(rows[0]?.count || 0),
      notify,
    });
  } catch (e) {
    fail(res, "获取未读失败");
  }
});

// 客户聊天：仅管家看自己的客户会话（平台管理改到 admin-web）
app.get("/api/conversations/customers", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    const isButler = Number(user.is_merchant) === 1;
    if (!isButler) return fail(res, "仅管家可查看客户聊天", 403);

    // 管家：与自己相关的服务咨询会话 + 普通客户私聊
    const [merchantRows] = await pool.query(
      "SELECT id FROM merchants WHERE user_id=? AND status=1",
      [user.id]
    );
    const merchantIds = merchantRows.map((m) => m.id);

    const [rows] = await pool.query(
      `SELECT c.*,
        CASE WHEN c.user_a=? THEN ub.nickname ELSE ua.nickname END AS peer_name,
        CASE WHEN c.user_a=? THEN ub.id ELSE ua.id END AS peer_id,
        CASE WHEN c.user_a=? THEN ub.avatar ELSE ua.avatar END AS peer_avatar,
        CASE WHEN c.user_a=? THEN ub.is_merchant ELSE ua.is_merchant END AS peer_is_merchant,
        m.name AS merchant_name,
        (SELECT content FROM messages msg WHERE msg.conversation_id=c.id ORDER BY id DESC LIMIT 1) AS last_message
       FROM conversations c
       JOIN users ua ON ua.id=c.user_a
       JOIN users ub ON ub.id=c.user_b
       LEFT JOIN merchants m ON m.id=c.merchant_id
       WHERE (c.user_a=? OR c.user_b=?)
       ORDER BY c.updated_at DESC`,
      [user.id, user.id, user.id, user.id, user.id, user.id]
    );

    const list = rows
      .filter((c) => {
        if (c.merchant_id && merchantIds.includes(Number(c.merchant_id))) return true;
        // 对方不是管家，视为客户私聊
        return !Number(c.peer_is_merchant);
      })
      .map((c) => ({
        ...c,
        is_service: Boolean(c.merchant_id),
        can_open: true,
      }));

    ok(res, list);
  } catch (e) {
    console.error(e);
    fail(res, "获取客户聊天失败");
  }
});

app.post("/api/conversations", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    const peerId = Number(req.body.peer_id);
    if (!peerId || peerId === user.id) return fail(res, "无效的聊天对象");

    const a = Math.min(user.id, peerId);
    const b = Math.max(user.id, peerId);
    const [exist] = await pool.query(
      "SELECT id FROM conversations WHERE user_a=? AND user_b=?",
      [a, b]
    );
    let convId;
    if (exist.length) {
      convId = exist[0].id;
    } else {
      const [result] = await pool.query(
        "INSERT INTO conversations (user_a, user_b) VALUES (?, ?)",
        [a, b]
      );
      convId = result.insertId;
    }

    // 若对方是管家，首句自动回复欢迎语
    const [peerUser] = await pool.query(
      "SELECT id, nickname, is_merchant FROM users WHERE id=?",
      [peerId]
    );
    if (peerUser.length && Number(peerUser[0].is_merchant) === 1) {
      const [m] = await pool.query(
        "SELECT id, name FROM merchants WHERE user_id=? AND status=1 LIMIT 1",
        [peerId]
      );
      if (m.length) {
        await pool.query("UPDATE conversations SET merchant_id=? WHERE id=?", [
          m[0].id,
          convId,
        ]);
        await ensureButlerWelcome(convId, peerId, m[0].name);
      }
    }

    ok(res, { id: convId });
  } catch (e) {
    fail(res, "创建会话失败");
  }
});

app.get("/api/conversations/:id", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    const convId = Number(req.params.id);
    const [rows] = await pool.query("SELECT * FROM conversations WHERE id=?", [convId]);
    if (
      !rows.length ||
      (rows[0].user_a !== user.id && rows[0].user_b !== user.id)
    ) {
      return fail(res, "无权查看该会话");
    }
    const conv = rows[0];
    const peerId = conv.user_a === user.id ? conv.user_b : conv.user_a;
    const [peerRows] = await pool.query(
      "SELECT id, nickname, avatar, is_merchant FROM users WHERE id=?",
      [peerId]
    );
    const peer = peerRows[0] || null;
    let peerMerchant = null;
    try {
      peerMerchant = await getMerchantByUserId(peerId);
    } catch (e) {
      console.warn("[conversations/:id] peerMerchant skipped:", e.message || e);
    }

    // 跟「认证管家」聊天 → 可预约下单；跟普通人聊天 → 无预约条
    let merchant = null;
    if (conv.merchant_id) {
      const [m] = await pool.query(
        "SELECT * FROM merchants WHERE id=? AND status=1",
        [conv.merchant_id]
      );
      merchant = m[0] || null;
    }
    if (!merchant && peer && Number(peer.is_merchant) === 1) {
      const [m] = await pool.query(
        "SELECT * FROM merchants WHERE user_id=? AND status=1 LIMIT 1",
        [peerId]
      );
      merchant = m[0] || null;
      if (!merchant) {
        const [ins] = await pool.query(
          `INSERT INTO merchants (user_id, name, title, category, info, image_url, sort, status)
           VALUES (?, ?, '认证管家', '衣橱管理', '已开通上门服务，可先聊再约', '/assets/merchants/butler1.jpg', 99, 1)`,
          [peerId, peer.nickname || "管家"]
        );
        const [created] = await pool.query("SELECT * FROM merchants WHERE id=?", [
          ins.insertId,
        ]);
        merchant = created[0] || null;
      }
      if (merchant && !conv.merchant_id) {
        await pool.query("UPDATE conversations SET merchant_id=? WHERE id=?", [
          merchant.id,
          convId,
        ]);
      }
    }

    // 只有对方是管家、且我不是该管家本人时，才显示预约下单
    const isButlerChat = Boolean(merchant) && Number(merchant.user_id) !== Number(user.id);

    // 打开与管家的会话时，若还没有消息则补发首句欢迎语
    if (isButlerChat && merchant?.user_id) {
      await ensureButlerWelcome(convId, merchant.user_id, merchant.name);
    }

    ok(res, {
      ...conv,
      merchant_id: merchant?.id || conv.merchant_id || null,
      peer_id: peerId,
      peer,
      merchant: isButlerChat ? merchant : null,
      is_butler_chat: isButlerChat,
      peer_is_online: isUserOnline(peerId) ? 1 : 0,
      peer_ai_reply_enabled: isButlerChat ? (Number(peerMerchant?.ai_reply_enabled ?? 1) === 1 ? 1 : 0) : null,
    });
  } catch (e) {
    console.error(e);
    fail(res, "获取会话失败");
  }
});

app.get("/api/conversations/:id/messages", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    const convId = Number(req.params.id);
    const [conv] = await pool.query("SELECT * FROM conversations WHERE id=?", [convId]);
    const isMember =
      conv.length && (conv[0].user_a === user.id || conv[0].user_b === user.id);
    if (!conv.length || !isMember) {
      return fail(res, "无权查看该会话");
    }
    // 我打开会话 = 看到对方发来的消息 => 标记为已读（仅会话成员）
    if (isMember) {
      await pool.query(
        "UPDATE messages SET is_read=1 WHERE conversation_id=? AND sender_id<>? AND is_read=0",
        [convId, user.id]
      );
    }
    const [rows] = await pool.query(
      `SELECT m.*, u.nickname FROM messages m
       JOIN users u ON u.id=m.sender_id
       WHERE m.conversation_id=?
       ORDER BY m.id ASC
       LIMIT 200`,
      [convId]
    );
    ok(res, rows);
  } catch (e) {
    fail(res, "获取消息失败");
  }
});

app.post("/api/conversations/:id/messages", (req, res, next) => {
  const ct = String(req.headers["content-type"] || "");
  if (ct.includes("multipart/form-data")) {
    // 兼容旧字段 image，以及 media（图/视频）
    return upload.any()(req, res, next);
  }
  next();
}, async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    const convId = Number(req.params.id);

    const [convRows] = await pool.query("SELECT * FROM conversations WHERE id=?", [convId]);
    if (!convRows.length || (convRows[0].user_a !== user.id && convRows[0].user_b !== user.id)) {
      return fail(res, "无权发送消息");
    }
    const conv = convRows[0];

    let content = sanitizeChatContact(req.body?.content || "");
    let msgType = String(req.body?.msg_type || "text").trim() || "text";
    let mediaUrl = req.body?.media_url ? String(req.body.media_url).trim() : null;

    const file =
      (Array.isArray(req.files) && req.files[0]) ||
      req.file ||
      null;
    if (file) {
      const mime = String(file.mimetype || "");
      mediaUrl = `/uploads/${file.filename}`;
      if (mime.startsWith("video/")) {
        msgType = "video";
        if (!content) content = "[视频]";
      } else {
        msgType = "image";
        if (!content) content = "[图片]";
      }
    } else if (mediaUrl) {
      // 衣橱单品：直接引用已有图片 URL
      if (!["image", "video", "clothes"].includes(msgType)) msgType = "clothes";
      if (!content) content = msgType === "clothes" ? "[衣橱单品]" : "[图片]";
      // 只允许站内 uploads / 相对路径，防外链滥发
      if (!mediaUrl.startsWith("/uploads/") && !mediaUrl.startsWith("uploads/")) {
        return fail(res, "非法媒体地址");
      }
      if (mediaUrl.startsWith("uploads/")) mediaUrl = "/" + mediaUrl;
    } else {
      msgType = "text";
    }

    if (!content && !mediaUrl) return fail(res, "消息不能为空");
    if (content.length > 1000) return fail(res, "消息过长");

    const [result] = await pool.query(
      `INSERT INTO messages (conversation_id, sender_id, content, msg_type, media_url, is_read)
       VALUES (?, ?, ?, ?, ?, 0)`,
      [convId, user.id, content || (msgType === "video" ? "[视频]" : "[图片]"), msgType, mediaUrl]
    );
    await pool.query("UPDATE conversations SET updated_at=NOW() WHERE id=?", [convId]);
    await pool.query("DELETE FROM conversation_hides WHERE conversation_id=?", [convId]);

    // 对方是不在线的管家且开启 AI 代回时，由 AI 以管家身份回复
    const peerId = conv.user_a === user.id ? conv.user_b : conv.user_a;
    if (peerId !== user.id && msgType === "text" && content) {
      const peerMerchant = await getMerchantByUserId(peerId);
      if (peerMerchant) {
        try {
          await butlerAiReplyForMessage({
            convId,
            senderId: user.id,
            peerId,
            content,
            merchant: peerMerchant,
          });
        } catch (e) {
          console.warn("[butler-ai-reply] skipped:", e.message || e);
        }
      }
    }

    ok(res, {
      id: result.insertId,
      conversation_id: convId,
      sender_id: user.id,
      content: content || (msgType === "video" ? "[视频]" : "[图片]"),
      msg_type: msgType,
      media_url: mediaUrl,
      is_read: 0,
      nickname: user.nickname,
    });
  } catch (e) {
    console.error(e);
    fail(res, "发送失败");
  }
});

async function assertConvMember(convId, userId) {
  const [rows] = await pool.query("SELECT * FROM conversations WHERE id=?", [convId]);
  if (!rows.length) return null;
  const c = rows[0];
  if (Number(c.user_a) !== Number(userId) && Number(c.user_b) !== Number(userId)) return null;
  return c;
}

// 删除聊天记录（清空该会话全部消息）
app.delete("/api/conversations/:id/messages", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    const convId = Number(req.params.id);
    const conv = await assertConvMember(convId, user.id);
    if (!conv) return fail(res, "无权操作该会话", 403);
    await pool.query("DELETE FROM messages WHERE conversation_id=?", [convId]);
    await pool.query("UPDATE conversations SET updated_at=NOW() WHERE id=?", [convId]);
    ok(res, { cleared: true }, "聊天记录已删除");
  } catch (e) {
    console.error(e);
    fail(res, "删除失败");
  }
});

// 隐藏会话（仅对自己隐藏；对方发新消息后会重新出现）
app.post("/api/conversations/:id/hide", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    const convId = Number(req.params.id);
    const conv = await assertConvMember(convId, user.id);
    if (!conv) return fail(res, "无权操作该会话", 403);
    await pool.query(
      "INSERT IGNORE INTO conversation_hides (user_id, conversation_id) VALUES (?, ?)",
      [user.id, convId]
    );
    ok(res, { hidden: true }, "已隐藏");
  } catch (e) {
    console.error(e);
    fail(res, "隐藏失败");
  }
});

/* ---------- 衣橱（形象管理） ---------- */
app.get("/api/clothes/quota", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    ok(res, await getWardrobeQuota(user.id));
  } catch (e) {
    console.error(e);
    fail(res, "获取衣橱额度失败");
  }
});

app.get("/api/clothes", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    const [rows] = await pool.query(
      `SELECT c.*, cat.name AS category_name
       FROM clothes c
       LEFT JOIN categories cat ON cat.id=c.category_id
       WHERE c.user_id=?
       ORDER BY c.id DESC`,
      [user.id]
    );
    const quota = await getWardrobeQuota(user.id);
    ok(res, { list: rows, quota });
  } catch (e) {
    fail(res, "获取衣橱失败");
  }
});

app.get("/api/clothes/:id", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    const id = Number(req.params.id);
    if (!id) return fail(res, "无效衣物");
    const [rows] = await pool.query(
      `SELECT c.*, cat.name AS category_name
       FROM clothes c
       LEFT JOIN categories cat ON cat.id=c.category_id
       WHERE c.id=? AND c.user_id=?
       LIMIT 1`,
      [id, user.id]
    );
    if (!rows.length) return fail(res, "衣物不存在", 404);
    ok(res, rows[0]);
  } catch (e) {
    fail(res, "获取衣物失败");
  }
});

/** 单品搭配：先有场合/需求；按「上装+下装」槽位拼，禁止裙裤同套、同槽重复 */
app.get("/api/clothes/:id/pairings", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    const id = Number(req.params.id);
    if (!id) return fail(res, "无效衣物");
    const occasion = String(req.query.occasion || "").trim();
    const need = String(req.query.need || "").trim();
    if (!occasion && !need) return fail(res, "请先选择场合或填写搭配需求");

    const [mine] = await pool.query(
      `SELECT c.*, cat.name AS category_name
       FROM clothes c
       LEFT JOIN categories cat ON cat.id=c.category_id
       WHERE c.id=? AND c.user_id=? LIMIT 1`,
      [id, user.id]
    );
    if (!mine.length) return fail(res, "衣物不存在", 404);
    const base = mine[0];

    const [all] = await pool.query(
      `SELECT c.*, cat.name AS category_name
       FROM clothes c
       LEFT JOIN categories cat ON cat.id=c.category_id
       WHERE c.user_id=? AND c.id<>?
       ORDER BY c.id DESC`,
      [user.id, id]
    );

    const demand = `${occasion} ${need}`;
    const formal = /面试|正式|职场|通勤|商务|西服/.test(demand);
    const soft = /约会|聚会|温柔/.test(demand);
    const casual = /休闲|周末|日常|运动/.test(demand);

    const textOf = (c) => `${c.category_name || ""} ${c.name || ""}`;
    /** top / bottom / outer / shoe / other；裤子与裙子同属 bottom，互斥 */
    function slotOf(c) {
      const t = textOf(c);
      if (/鞋/.test(t)) return "shoe";
      if (/配饰|包包|包/.test(t) && !/上衣|裤|裙|外套|大衣/.test(t)) return "other";
      if (/外套|大衣|西装|西服|夹克/.test(t)) return "outer";
      if (/裤|裙|半身裙|牛仔裤/.test(t)) return "bottom";
      if (/上衣|衬衫|T恤|卫衣|开衫|针织|毛衣|背心/.test(t)) return "top";
      return "other";
    }
    const seasonOk = (c) =>
      !base.season ||
      !c.season ||
      base.season === "四季" ||
      c.season === "四季" ||
      base.season === c.season;

    function scoreInSlot(c, slot) {
      if (slotOf(c) !== slot) return -1;
      let s = 10;
      if (seasonOk(c)) s += 4;
      const blob = textOf(c) + String(c.color || "");
      if (slot === "bottom") {
        if (formal && /裤|西裤|西装裤|黑|灰|深蓝/.test(blob)) s += 5;
        if (formal && /裙|半身裙|粉|亮/.test(blob)) s -= 4;
        if (soft && /裙|半身裙|米色|粉|白/.test(blob)) s += 5;
        if (soft && /运动裤|牛仔裤/.test(blob)) s -= 2;
        if (casual && /牛仔|休闲裤|运动/.test(blob)) s += 3;
      }
      if (slot === "top") {
        if (formal && /衬衫|白|黑|灰|蓝/.test(blob)) s += 4;
        if (soft && /白|粉|米色|针织|开衫/.test(blob)) s += 3;
        if (casual && /T恤|卫衣/.test(blob)) s += 3;
      }
      if (slot === "outer") {
        if (formal && /西|大衣|黑|灰|深蓝/.test(blob)) s += 4;
        if (soft && /开衫|薄外套|米色/.test(blob)) s += 2;
        // 约会场景整套商务西服通常不合适
        if (soft && /西服|西装|领带/.test(blob)) s -= 6;
      }
      if (slot === "shoe") {
        if (formal && /皮鞋|黑|深/.test(blob)) s += 3;
        if (casual && /运动|帆布/.test(blob)) s += 3;
      }
      return s;
    }

    const baseSlot = slotOf(base);
    const required = [];
    if (baseSlot === "top") required.push("bottom");
    else if (baseSlot === "bottom") required.push("top");
    else if (baseSlot === "outer" || baseSlot === "shoe" || baseSlot === "other") {
      required.push("top", "bottom");
    } else {
      required.push("top", "bottom");
    }
    const optional = ["outer", "shoe"].filter((s) => s !== baseSlot);

    function rankedFor(slot) {
      return all
        .map((c) => ({ c, score: scoreInSlot(c, slot) }))
        .filter((x) => x.score >= 0)
        .sort((a, b) => b.score - a.score || Number(b.c.id) - Number(a.c.id));
    }

    const pools = {
      top: rankedFor("top"),
      bottom: rankedFor("bottom"),
      outer: rankedFor("outer"),
      shoe: rankedFor("shoe"),
    };

    function pick(slot, exclude, offset = 0) {
      const list = pools[slot] || [];
      const hits = list.filter((x) => !exclude.has(x.c.id));
      return hits[offset] || null;
    }

    function toItem(p) {
      return {
        id: p.id,
        name: p.name,
        color: p.color,
        season: p.season,
        image: p.image,
        category_name: p.category_name,
        slot: slotOf(p),
      };
    }

    const label = occasion || need.slice(0, 12) || "出门";
    const outfits = [];
    const usedCore = new Set(); // 核心件尽量不重复，让多套方案有区别

    for (let i = 0; i < 6 && outfits.length < 3; i++) {
      const exclude = new Set([base.id, ...usedCore]);
      const pieces = [base];
      let okOutfit = true;
      const pickedSlots = new Set([baseSlot].filter((s) => s !== "other"));

      for (const slot of required) {
        if (pickedSlots.has(slot)) continue;
        const hit = pick(slot, exclude, i);
        if (!hit) {
          okOutfit = false;
          break;
        }
        pieces.push(hit.c);
        exclude.add(hit.c.id);
        pickedSlots.add(slot);
      }
      if (!okOutfit) continue;

      // 可选：外套 / 鞋（有则补，没有也行）
      for (const slot of optional) {
        if (pickedSlots.has(slot)) continue;
        const hit = pick(slot, exclude, Math.min(i, 1));
        if (!hit || hit.score < 8) continue;
        // 约会不要硬塞商务西服
        if (slot === "outer" && soft && /西服|西装|领带/.test(textOf(hit.c))) continue;
        pieces.push(hit.c);
        exclude.add(hit.c.id);
        pickedSlots.add(slot);
      }

      // 校验：一套里最多一件 top、一件 bottom；禁止只有同槽乱拼
      const slots = pieces.map(slotOf);
      const tops = slots.filter((s) => s === "top").length;
      const bottoms = slots.filter((s) => s === "bottom").length;
      if (tops > 1 || bottoms > 1) continue;
      if (required.includes("top") && tops < 1 && baseSlot !== "top") continue;
      if (required.includes("bottom") && bottoms < 1 && baseSlot !== "bottom") continue;

      // 展示顺序：上 → 下 → 外 → 鞋 → 主件兜底
      const order = { top: 1, bottom: 2, outer: 3, shoe: 4, other: 5 };
      pieces.sort((a, b) => (order[slotOf(a)] || 9) - (order[slotOf(b)] || 9));

      const coreIds = pieces.filter((p) => ["top", "bottom"].includes(slotOf(p))).map((p) => p.id);
      const sig = coreIds.sort().join("-");
      if (outfits.some((o) => o._sig === sig)) continue;
      coreIds.forEach((cid) => {
        if (cid !== base.id) usedCore.add(cid);
      });

      const names = pieces
        .filter((p) => p.id !== base.id)
        .map((p) => p.name)
        .join(" + ");
      outfits.push({
        _sig: sig,
        title: `「${label}」方案 ${outfits.length + 1}`,
        reason: `围绕「${base.name}」补齐上装/下装：${names || "待补充"}`,
        occasion: occasion || "",
        need: need || "",
        items: pieces.map(toItem),
      });
    }

    outfits.forEach((o) => delete o._sig);
    ok(res, { cloth: { ...base, slot: baseSlot }, outfits, occasion, need });
  } catch (e) {
    console.error(e);
    fail(res, "生成搭配失败");
  }
});

async function markWardrobeUnlocked(userId, outTradeNo, tradeNo, rawNotify) {
  await pool.query("UPDATE users SET wardrobe_unlocked=1 WHERE id=?", [userId]);
  try {
    await pool.query(
      `UPDATE alipay_orders
       SET status='paid', trade_no=?, raw_notify=?, paid_at=NOW()
       WHERE out_trade_no=? AND status<>'paid'`,
      [tradeNo || null, rawNotify ? JSON.stringify(rawNotify) : null, outTradeNo]
    );
  } catch (_) {}
  try {
    await pool.query(
      `INSERT INTO platform_fees (user_id, order_id, fee_type, amount, remark)
       VALUES (?, NULL, 'wardrobe_unlock', ?, ?)`,
      [
        userId,
        WARDROBE_UNLOCK_FEE,
        `衣橱永久解锁（支付宝${outTradeNo || ""}，最多${WARDROBE_MAX_LIMIT}件）`,
      ]
    );
  } catch (_) {}
}

/** 前端探测：是否已配置支付宝沙箱 */
app.get("/api/alipay/status", (_req, res) => {
  ok(res, {
    configured: alipay.isAlipayConfigured(),
    sandbox: alipay.isSandbox(),
    unlockFee: WARDROBE_UNLOCK_FEE,
    maxLimit: WARDROBE_MAX_LIMIT,
    freeLimit: WARDROBE_FREE_LIMIT,
  });
});

/** 衣橱解锁：创建支付宝沙箱支付单，返回自动跳转表单 HTML */
app.post("/api/clothes/unlock/pay", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    if (Number(user.wardrobe_unlocked) === 1) {
      return ok(res, { unlocked: true }, "已解锁");
    }
    if (!alipay.isAlipayConfigured()) {
      return fail(
        res,
        "服务器尚未配置支付宝沙箱（ALIPAY_APP_ID / PRIVATE_KEY / PUBLIC_KEY）",
        503
      );
    }

    const outTradeNo = alipay.makeOutTradeNo("W");
    await pool.query(
      `INSERT INTO alipay_orders (out_trade_no, user_id, fee_type, amount, status)
       VALUES (?, ?, 'wardrobe_unlock', ?, 'pending')`,
      [outTradeNo, user.id, WARDROBE_UNLOCK_FEE]
    );

    const html = alipay.buildWapPayHtml({
      outTradeNo,
      amount: WARDROBE_UNLOCK_FEE,
      subject: `衣境衣橱永久解锁(最多${WARDROBE_MAX_LIMIT}件)`,
      returnPath: "/pages/image-manage.html",
    });

    ok(res, {
      out_trade_no: outTradeNo,
      amount: WARDROBE_UNLOCK_FEE,
      pay_html: html,
      sandbox: alipay.isSandbox(),
    });
  } catch (e) {
    console.error(e);
    fail(res, e.message || "创建支付失败");
  }
});

/** 查询解锁支付结果（从支付宝 return_url 回来后轮询） */
app.get("/api/clothes/unlock/status", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    const outTradeNo = String(req.query.out_trade_no || "").trim();
    const quota = await getWardrobeQuota(user.id);
    if (!outTradeNo) {
      return ok(res, { unlocked: quota.unlocked, quota });
    }
    const [rows] = await pool.query(
      "SELECT * FROM alipay_orders WHERE out_trade_no=? AND user_id=? LIMIT 1",
      [outTradeNo, user.id]
    );
    const order = rows[0] || null;
    ok(res, {
      unlocked: quota.unlocked,
      quota,
      order: order
        ? {
            out_trade_no: order.out_trade_no,
            status: order.status,
            amount: order.amount,
            trade_no: order.trade_no,
          }
        : null,
    });
  } catch (e) {
    fail(res, "查询失败");
  }
});

/**
 * 演示兜底：未配置支付宝时，仍可用「我已支付」点通（答辩本地演示）
 * 配置了沙箱后必须走 /unlock/pay，禁止直接 paid:true
 */
app.post("/api/clothes/unlock", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    if (Number(user.wardrobe_unlocked) === 1) {
      return ok(res, { unlocked: true }, "已解锁");
    }
    if (alipay.isAlipayConfigured()) {
      return fail(res, "请使用支付宝沙箱支付解锁", 400);
    }
    if (!req.body?.paid) return fail(res, "请先完成支付");
    await markWardrobeUnlocked(user.id, `DEMO${Date.now()}`, null, { demo: true });
    ok(
      res,
      {
        unlocked: true,
        unlockFee: WARDROBE_UNLOCK_FEE,
        maxLimit: WARDROBE_MAX_LIMIT,
        quota: await getWardrobeQuota(user.id),
        demo: true,
      },
      `衣橱已永久解锁（演示），最多可存 ${WARDROBE_MAX_LIMIT} 件`
    );
  } catch (e) {
    console.error(e);
    fail(res, "解锁失败");
  }
});

/** 支付宝异步通知（必须公网可访问，如 https://yijing.bond/api/alipay/notify） */
app.post("/api/alipay/notify", async (req, res) => {
  try {
    const body = req.body || {};
    if (!alipay.verifyParams(body)) {
      console.warn("[alipay notify] sign verify fail");
      return res.send("fail");
    }
    const tradeStatus = String(body.trade_status || "");
    const outTradeNo = String(body.out_trade_no || "");
    const tradeNo = String(body.trade_no || "");
    if (!outTradeNo) return res.send("fail");

    if (tradeStatus !== "TRADE_SUCCESS" && tradeStatus !== "TRADE_FINISHED") {
      return res.send("success");
    }

    const [rows] = await pool.query(
      "SELECT * FROM alipay_orders WHERE out_trade_no=? LIMIT 1",
      [outTradeNo]
    );
    if (!rows.length) {
      console.warn("[alipay notify] order missing", outTradeNo);
      return res.send("fail");
    }
    const order = rows[0];
    if (order.status === "paid") return res.send("success");

    const paidAmount = Number(body.total_amount);
    if (Math.abs(Number(order.amount) - paidAmount) > 0.009) {
      console.warn("[alipay notify] amount mismatch", order.amount, paidAmount);
      return res.send("fail");
    }

    if (order.fee_type === "wardrobe_unlock") {
      await markWardrobeUnlocked(order.user_id, outTradeNo, tradeNo, body);
    } else {
      await pool.query(
        `UPDATE alipay_orders SET status='paid', trade_no=?, raw_notify=?, paid_at=NOW()
         WHERE out_trade_no=?`,
        [tradeNo, JSON.stringify(body), outTradeNo]
      );
    }
    res.send("success");
  } catch (e) {
    console.error("[alipay notify]", e);
    res.send("fail");
  }
});

app.post("/api/clothes", upload.single("image"), async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    const quota = await getWardrobeQuota(user.id);
    if (!quota.canAdd) {
      if (quota.unlocked) {
        return fail(res, `衣橱已满（最多 ${WARDROBE_MAX_LIMIT} 件），请先删除旧衣物`);
      }
      return fail(
        res,
        `免费格子已满（${WARDROBE_FREE_LIMIT}件），支付 ¥${WARDROBE_UNLOCK_FEE} 可永久解锁，最多存 ${WARDROBE_MAX_LIMIT} 件`
      );
    }
    const { name, category_id, color, season, remark } = req.body;
    if (!name) return fail(res, "请填写衣物名称");
    const image = req.file ? `/uploads/${req.file.filename}` : null;
    const [result] = await pool.query(
      `INSERT INTO clothes (user_id, category_id, name, color, season, image, remark)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [user.id, category_id || null, name, color || null, season || null, image, remark || null]
    );
    ok(res, { id: result.insertId, quota: await getWardrobeQuota(user.id) }, "添加成功");
  } catch (e) {
    fail(res, "添加失败");
  }
});

app.put("/api/clothes/:id", upload.single("image"), async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    const id = Number(req.params.id);
    if (!id) return fail(res, "无效衣物");
    const [owned] = await pool.query("SELECT id, image FROM clothes WHERE id=? AND user_id=?", [
      id,
      user.id,
    ]);
    if (!owned.length) return fail(res, "衣物不存在");
    const { name, category_id, color, season, remark } = req.body;
    if (!name || !String(name).trim()) return fail(res, "请填写衣物名称");
    const image = req.file ? `/uploads/${req.file.filename}` : owned[0].image;
    await pool.query(
      `UPDATE clothes
       SET category_id=?, name=?, color=?, season=?, image=?, remark=?
       WHERE id=? AND user_id=?`,
      [
        category_id || null,
        String(name).trim(),
        color || null,
        season || null,
        image,
        remark || null,
        id,
        user.id,
      ]
    );
    ok(res, { id }, "已修改");
  } catch (e) {
    console.error(e);
    fail(res, "修改失败");
  }
});

app.delete("/api/clothes/:id", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    const id = Number(req.params.id);
    if (!id) return fail(res, "无效衣物");
    const [result] = await pool.query("DELETE FROM clothes WHERE id=? AND user_id=?", [
      id,
      user.id,
    ]);
    if (!result.affectedRows) return fail(res, "衣物不存在");
    ok(res, { quota: await getWardrobeQuota(user.id) }, "已删除");
  } catch (e) {
    console.error(e);
    fail(res, "删除失败");
  }
});

app.get("/api/categories", async (_req, res) => {
  try {
    const [rows] = await pool.query("SELECT * FROM categories ORDER BY sort ASC");
    ok(res, rows);
  } catch (e) {
    fail(res, "获取分类失败");
  }
});

/* ---------- 管理员（RBAC） ---------- */
/** 所有 /api/admin/* 必须从 admin-web 带 x-admin-client:1，前台不可调 */
app.use("/api/admin", (req, res, next) => {
  if (!isAdminClient(req)) return fail(res, "请从管理后台登录访问", 403);
  next();
});

app.get("/api/admin/overview", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    if (!(await requirePerm(user, "admin.overview"))) return fail(res, "无权限", 403);

    const [[u]] = await pool.query("SELECT COUNT(*) AS c FROM users");
    const [[p]] = await pool.query("SELECT COUNT(*) AS c FROM posts");
    const [[o]] = await pool.query("SELECT COUNT(*) AS c FROM orders");
    const [[m]] = await pool.query("SELECT COUNT(*) AS c FROM merchants WHERE status=1");
    ok(res, {
      users: u.c,
      posts: p.c,
      orders: o.c,
      merchants: m.c,
      // 方便核对 Navicat 是否连错库
      db_host: process.env.DB_HOST || "127.0.0.1",
      db_port: Number(process.env.DB_PORT || 3306),
      db_name: process.env.DB_NAME || "yijing_clothing",
    });
  } catch (e) {
    console.error(e);
    fail(res, "获取概览失败");
  }
});

/** 超管：立刻清掉无身份管家/其他用户/旧帖（与 migrate 同逻辑，可手动触发） */
app.post("/api/admin/cleanup-ghosts", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    if (!Number(user.is_admin)) return fail(res, "仅超管可执行", 403);
    if (String(req.body?.confirm || "") !== "CLEAR") return fail(res, "请传 confirm=CLEAR");

    const keepPhone = "17334358674";
    const [keepRows] = await pool.query("SELECT id FROM users WHERE account=? LIMIT 1", [
      keepPhone,
    ]);
    if (!keepRows.length) return fail(res, "找不到超管账号");
    const keepId = keepRows[0].id;

    const run = async (sql, params = []) => {
      try {
        const [r] = await pool.query(sql, params);
        return r.affectedRows || 0;
      } catch (e) {
        if (e.code === "ER_NO_SUCH_TABLE" || e.code === "ER_BAD_FIELD_ERROR") return 0;
        throw e;
      }
    };

    await run("DELETE FROM post_likes");
    await run("DELETE FROM post_favorites");
    await run("DELETE FROM post_comments");
    await run("DELETE FROM posts");
    await run("DELETE FROM notifications");
    await run("DELETE FROM ai_chat_messages WHERE user_id<>?", [keepId]);
    await run("DELETE FROM ai_chat_sessions WHERE user_id<>?", [keepId]);
    await run("DELETE FROM merchant_reviews");
    await run("DELETE FROM merchant_works");
    await run("DELETE FROM merchants");
    await run(
      `DELETE m FROM messages m
       INNER JOIN conversations cv ON cv.id=m.conversation_id
       WHERE cv.user_a<>? OR cv.user_b<>?`,
      [keepId, keepId]
    );
    await run("DELETE FROM conversations WHERE user_a<>? OR user_b<>?", [keepId, keepId]);
    await run("DELETE FROM follows WHERE follower_id<>? OR following_id<>?", [keepId, keepId]);
    await run("DELETE FROM clothes WHERE user_id<>?", [keepId]);
    await run("DELETE FROM user_profiles WHERE user_id<>?", [keepId]);
    await run("DELETE FROM user_addresses WHERE user_id<>?", [keepId]);
    await run("DELETE FROM analysis_records WHERE user_id<>?", [keepId]);
    await run("DELETE FROM orders WHERE user_id<>?", [keepId]);
    const deletedUsers = await run("DELETE FROM users WHERE id<>?", [keepId]);

    const [[u]] = await pool.query("SELECT COUNT(*) AS c FROM users");
    const [[m]] = await pool.query("SELECT COUNT(*) AS c FROM merchants");
    const [[p]] = await pool.query("SELECT COUNT(*) AS c FROM posts");
    ok(
      res,
      {
        deletedUsers,
        users: u.c,
        merchants: m.c,
        posts: p.c,
        db_host: process.env.DB_HOST || "127.0.0.1",
        db_name: process.env.DB_NAME || "yijing_clothing",
      },
      "已清理无身份管家与多余用户"
    );
  } catch (e) {
    console.error(e);
    fail(res, e.message || "清理失败");
  }
});

app.get("/api/admin/users", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    if (!(await requirePerm(user, "admin.users"))) return fail(res, "无权限", 403);
    const [rows] = await pool.query(
      `SELECT id, nickname, account, avatar, signature, location, is_merchant, is_admin, status, created_at
       FROM users
       ORDER BY id DESC
       LIMIT 300`
    );
    let ur = [];
    try {
      const [roleRows] = await pool.query(
        `SELECT ur.user_id, r.code, r.name
         FROM user_roles ur
         JOIN roles r ON r.id = ur.role_id`
      );
      ur = roleRows;
    } catch (_) {
      ur = [];
    }
    const roleMap = {};
    for (const row of ur) {
      if (!roleMap[row.user_id]) roleMap[row.user_id] = [];
      roleMap[row.user_id].push({ code: row.code, name: row.name });
    }
    ok(
      res,
      rows.map((u) => ({ ...u, roles: roleMap[u.id] || [] }))
    );
  } catch (e) {
    console.error(e);
    fail(res, "获取用户失败");
  }
});

app.post("/api/admin/users/:id/status", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    if (!(await requirePerm(user, "admin.users"))) return fail(res, "无权限", 403);
    const targetId = Number(req.params.id);
    const status = Number(req.body?.status);
    if (![0, 1].includes(status)) return fail(res, "状态无效");
    if (targetId === user.id) return fail(res, "不能停用自己");
    const [rows] = await pool.query("SELECT id, is_admin FROM users WHERE id=?", [targetId]);
    if (!rows.length) return fail(res, "用户不存在");
    if (Number(rows[0].is_admin) === 1) return fail(res, "不能停用管理员");
    await pool.query("UPDATE users SET status=? WHERE id=?", [status, targetId]);
    ok(res, { id: targetId, status }, status ? "已启用用户" : "已停用用户");
  } catch (e) {
    fail(res, "更新用户失败");
  }
});

app.post("/api/admin/users/:id/role", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    if (!(await requirePerm(user, "admin.users"))) return fail(res, "无权限", 403);
    const targetId = Number(req.params.id);
    const isMerchant = Number(req.body?.is_merchant) ? 1 : 0;
    if (targetId === user.id) return fail(res, "请用升级流程管理自己的管家身份");
    await pool.query("UPDATE users SET is_merchant=? WHERE id=?", [isMerchant, targetId]);
    ok(res, { id: targetId, is_merchant: isMerchant }, "角色已更新");
  } catch (e) {
    fail(res, "更新角色失败");
  }
});

app.get("/api/admin/posts", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    if (!(await requirePerm(user, "admin.posts"))) return fail(res, "无权限", 403);
    const [rows] = await pool.query(
      `SELECT p.*, u.nickname, u.account
       FROM posts p
       JOIN users u ON u.id=p.user_id
       ORDER BY p.id DESC
       LIMIT 200`
    );
    ok(res, rows);
  } catch (e) {
    fail(res, "获取内容失败");
  }
});

app.post("/api/admin/posts/:id/takedown", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    if (!(await requirePerm(user, "admin.posts"))) return fail(res, "无权限", 403);
    const postId = Number(req.params.id);
    const reason = String(req.body?.reason || "").trim() || "违反平台规范";
    const [rows] = await pool.query(
      "SELECT id, user_id, content FROM posts WHERE id=? LIMIT 1",
      [postId]
    );
    if (!rows.length) return fail(res, "内容不存在");
    await pool.query(
      "UPDATE posts SET review_status='taken_down', review_note=? WHERE id=?",
      [reason, postId]
    );
    const excerpt = String(rows[0].content || "你的分享").slice(0, 40);
    await createSystemNotice({
      userId: rows[0].user_id,
      actorId: user.id,
      type: "post_takedown",
      postId,
      content: `你发布的「${excerpt}」因违规已下架：${reason}。内容仅你自己可见，不能编辑再发布。`,
    });
    ok(res, { id: postId, review_status: "taken_down", reason }, "已下架并通知作者");
  } catch (e) {
    console.error(e);
    fail(res, "下架失败");
  }
});

app.post("/api/admin/posts/:id/delete", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    if (!(await requirePerm(user, "admin.posts"))) return fail(res, "无权限", 403);
    const postId = Number(req.params.id);
    const reason = String(req.body?.reason || "").trim() || "违反平台规范";
    const [rows] = await pool.query(
      "SELECT id, user_id, content FROM posts WHERE id=? LIMIT 1",
      [postId]
    );
    if (!rows.length) return fail(res, "内容不存在");
    const excerpt = String(rows[0].content || "你的分享").slice(0, 40);
    await deletePostCascade(postId);
    await createSystemNotice({
      userId: rows[0].user_id,
      actorId: user.id,
      type: "post_deleted",
      postId: null,
      content: `你发布的「${excerpt}」因违规已删除：${reason}。如有疑问请在意见反馈中联系管理员。`,
    });
    ok(res, { id: postId }, "已删除并通知作者");
  } catch (e) {
    console.error(e);
    fail(res, "删除失败");
  }
});

app.get("/api/admin/orders", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    if (!(await requirePerm(user, "admin.orders"))) return fail(res, "无权限", 403);
    const [rows] = await pool.query(
      `SELECT o.*, u.nickname AS customer_name, u.account AS customer_account,
              m.name AS merchant_name, pf.amount AS commission_amount
       FROM orders o
       LEFT JOIN users u ON u.id=o.user_id
       LEFT JOIN merchants m ON m.id=o.merchant_id
       LEFT JOIN platform_fees pf ON pf.order_id = o.id AND pf.fee_type = 'commission'
       ORDER BY o.id DESC
       LIMIT 200`
    );
    ok(res, mapOrdersMoney(rows));
  } catch (e) {
    fail(res, "获取订单失败");
  }
});

app.get("/api/admin/merchants", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    if (!(await requirePerm(user, "admin.merchants"))) return fail(res, "无权限", 403);
    const [rows] = await pool.query(
      `SELECT m.*, u.nickname AS user_nickname, u.account AS user_account
       FROM merchants m
       LEFT JOIN users u ON u.id=m.user_id
       ORDER BY m.id DESC`
    );
    ok(res, rows);
  } catch (e) {
    fail(res, "获取管家失败");
  }
});

app.post("/api/admin/merchants/:id/status", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    if (!(await requirePerm(user, "admin.merchants"))) return fail(res, "无权限", 403);
    const id = Number(req.params.id);
    const status = Number(req.body?.status);
    if (![0, 1].includes(status)) return fail(res, "状态无效");
    await pool.query("UPDATE merchants SET status=? WHERE id=?", [status, id]);
    ok(res, { id, status }, status ? "已上架管家" : "已下架管家");
  } catch (e) {
    fail(res, "更新管家失败");
  }
});

app.get("/api/admin/banners", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    if (!(await requirePerm(user, "admin.banners"))) return fail(res, "无权限", 403);
    const [rows] = await pool.query(
      "SELECT id, title, subtitle, image_url, sort, status, created_at FROM banners ORDER BY sort ASC, id ASC"
    );
    ok(res, rows);
  } catch (e) {
    fail(res, "获取轮播失败");
  }
});

app.post("/api/admin/banners", upload.single("image"), async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    if (!(await requirePerm(user, "admin.banners"))) return fail(res, "无权限", 403);
    const title = String(req.body?.title || "").trim();
    const subtitle = String(req.body?.subtitle || "").trim();
    const sort = Number(req.body?.sort);
    const status = req.body?.status != null ? Number(req.body.status) : 1;
    let image_url = String(req.body?.image_url || "").trim();
    if (req.file) image_url = `/uploads/${req.file.filename}`;
    if (!title) return fail(res, "请填写标题");
    if (!image_url) return fail(res, "请上传图片或填写图片地址");
    const [result] = await pool.query(
      `INSERT INTO banners (title, subtitle, image_url, sort, status)
       VALUES (?, ?, ?, ?, ?)`,
      [
        title,
        subtitle || null,
        image_url,
        Number.isFinite(sort) ? sort : 0,
        status === 0 ? 0 : 1,
      ]
    );
    ok(res, { id: result.insertId }, "已添加轮播");
  } catch (e) {
    console.error(e);
    fail(res, "添加轮播失败");
  }
});

app.put("/api/admin/banners/:id", upload.single("image"), async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    if (!(await requirePerm(user, "admin.banners"))) return fail(res, "无权限", 403);
    const id = Number(req.params.id);
    if (!id) return fail(res, "无效轮播");
    const [rows] = await pool.query("SELECT * FROM banners WHERE id=? LIMIT 1", [id]);
    if (!rows.length) return fail(res, "轮播不存在", 404);
    const cur = rows[0];
    const title = String(req.body?.title ?? cur.title).trim();
    const subtitle =
      req.body?.subtitle != null ? String(req.body.subtitle).trim() : cur.subtitle;
    const sort =
      req.body?.sort != null && req.body.sort !== ""
        ? Number(req.body.sort)
        : Number(cur.sort);
    let image_url = cur.image_url;
    if (req.file) image_url = `/uploads/${req.file.filename}`;
    else if (req.body?.image_url != null && String(req.body.image_url).trim()) {
      image_url = String(req.body.image_url).trim();
    }
    if (!title) return fail(res, "请填写标题");
    if (!image_url) return fail(res, "请提供图片");
    await pool.query(
      `UPDATE banners SET title=?, subtitle=?, image_url=?, sort=? WHERE id=?`,
      [title, subtitle || null, image_url, Number.isFinite(sort) ? sort : 0, id]
    );
    ok(res, { id }, "已更新轮播");
  } catch (e) {
    console.error(e);
    fail(res, "更新轮播失败");
  }
});

app.post("/api/admin/banners/:id/status", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    if (!(await requirePerm(user, "admin.banners"))) return fail(res, "无权限", 403);
    const id = Number(req.params.id);
    const status = Number(req.body?.status);
    if (![0, 1].includes(status)) return fail(res, "状态无效");
    const [r] = await pool.query("UPDATE banners SET status=? WHERE id=?", [status, id]);
    if (!r.affectedRows) return fail(res, "轮播不存在", 404);
    ok(res, { id, status }, status ? "已上架" : "已下架");
  } catch (e) {
    fail(res, "更新状态失败");
  }
});

app.delete("/api/admin/banners/:id", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    if (!(await requirePerm(user, "admin.banners"))) return fail(res, "无权限", 403);
    const id = Number(req.params.id);
    const [r] = await pool.query("DELETE FROM banners WHERE id=?", [id]);
    if (!r.affectedRows) return fail(res, "轮播不存在", 404);
    ok(res, { id }, "已删除");
  } catch (e) {
    fail(res, "删除失败");
  }
});

app.get("/api/admin/roles", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    if (!(await requirePerm(user, "admin.roles"))) return fail(res, "无权限", 403);
    const [roles] = await pool.query("SELECT id, code, name FROM roles ORDER BY id");
    const [perms] = await pool.query("SELECT id, code, name FROM permissions ORDER BY id");
    const [rp] = await pool.query(
      `SELECT r.code AS role_code, p.code AS perm_code
       FROM role_permissions rp
       JOIN roles r ON r.id = rp.role_id
       JOIN permissions p ON p.id = rp.permission_id`
    );
    const matrix = {};
    for (const row of rp) {
      if (!matrix[row.role_code]) matrix[row.role_code] = [];
      matrix[row.role_code].push(row.perm_code);
    }
    const [users] = await pool.query(
      `SELECT id, nickname, account, is_admin, is_merchant, status
       FROM users ORDER BY id DESC LIMIT 200`
    );
    let ur = [];
    try {
      const [roleRows] = await pool.query(
        `SELECT ur.user_id, r.code, r.name
         FROM user_roles ur
         JOIN roles r ON r.id = ur.role_id`
      );
      ur = roleRows;
    } catch (_) {
      ur = [];
    }
    const roleMap = {};
    for (const row of ur) {
      if (!roleMap[row.user_id]) roleMap[row.user_id] = [];
      roleMap[row.user_id].push({ code: row.code, name: row.name });
    }
    ok(res, {
      roles,
      permissions: perms,
      matrix,
      users: users.map((u) => ({ ...u, roles: roleMap[u.id] || [] })),
    });
  } catch (e) {
    console.error(e);
    fail(res, "获取角色失败");
  }
});

app.post("/api/admin/users/:id/roles", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    if (!(await requirePerm(user, "admin.roles"))) return fail(res, "无权限", 403);
    const targetId = Number(req.params.id);
    const roleCodes = Array.isArray(req.body?.role_codes)
      ? req.body.role_codes.map(String)
      : [];
    const [target] = await pool.query("SELECT id FROM users WHERE id=?", [targetId]);
    if (!target.length) return fail(res, "用户不存在");

    await pool.query("DELETE FROM user_roles WHERE user_id=?", [targetId]);
    let isSuper = false;
    for (const code of roleCodes) {
      const [[role]] = await pool.query("SELECT id, code FROM roles WHERE code=?", [code]);
      if (!role) continue;
      await pool.query(
        "INSERT IGNORE INTO user_roles (user_id, role_id) VALUES (?, ?)",
        [targetId, role.id]
      );
      if (role.code === "super_admin") isSuper = true;
    }
    await pool.query("UPDATE users SET is_admin=? WHERE id=?", [isSuper ? 1 : 0, targetId]);
    const roles = await getUserRoles(targetId);
    ok(res, { id: targetId, roles, is_admin: isSuper ? 1 : 0 }, "角色已保存");
  } catch (e) {
    console.error(e);
    fail(res, "保存角色失败");
  }
});

app.get("/api/admin/geo-settings", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    if (!(await requirePerm(user, "admin.geo"))) return fail(res, "无权限", 403);
    ok(res, await loadGeoSettings());
  } catch (e) {
    console.error(e);
    fail(res, "获取位置配置失败");
  }
});

app.put("/api/admin/geo-settings", async (req, res) => {
  try {
    const user = await getUser(req);
    if (!user) return fail(res, "请先登录", 401);
    if (!(await requirePerm(user, "admin.geo"))) return fail(res, "无权限", 403);
    const enabled_provinces = Array.isArray(req.body?.enabled_provinces)
      ? req.body.enabled_provinces.map(String)
      : [];
    const enabled_cities = Array.isArray(req.body?.enabled_cities)
      ? req.body.enabled_cities.map(String)
      : [];
    const default_radius_km = Math.max(
      1,
      Math.min(500, Number(req.body?.default_radius_km) || 80)
    );
    const force_locate = Number(req.body?.force_locate) ? 1 : 0;
    await pool.query(
      `INSERT INTO geo_settings (id, enabled_provinces, enabled_cities, default_radius_km, force_locate)
       VALUES (1, CAST(? AS JSON), CAST(? AS JSON), ?, ?)
       ON DUPLICATE KEY UPDATE
         enabled_provinces=VALUES(enabled_provinces),
         enabled_cities=VALUES(enabled_cities),
         default_radius_km=VALUES(default_radius_km),
         force_locate=VALUES(force_locate)`,
      [
        JSON.stringify(enabled_provinces),
        JSON.stringify(enabled_cities),
        default_radius_km,
        force_locate,
      ]
    );
    ok(res, await loadGeoSettings(), "位置配置已保存");
  } catch (e) {
    console.error(e);
    fail(res, "保存位置配置失败");
  }
});

app.get("*", (req, res, next) => {
  if (req.path.startsWith("/api")) return next();
  const file = path.join(ROOT, req.path === "/" ? "index.html" : req.path);
  if (fs.existsSync(file) && fs.statSync(file).isFile()) return res.sendFile(file);
  res.sendFile(path.join(ROOT, "index.html"));
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`衣境服务已启动: http://127.0.0.1:${PORT}`);
  console.log(`（已监听 0.0.0.0，可供公网/容器访问）`);
});

Promise.allSettled([
  scrubMakeupTaxonomy(),
  ensureBannerAdminPerm(),
  ensureAlipayOrdersTable(),
  ensurePostModerationColumns(),
  ensureButlerOnlineColumn(),
]).then((results) => {
  const names = ["scrubMakeupTaxonomy", "ensureBannerAdminPerm", "ensureAlipayOrdersTable", "ensurePostModerationColumns", "ensureButlerOnlineColumn"];
  results.forEach((r, i) => {
    if (r.status === "rejected") {
      console.warn(`[startup] ${names[i]} failed:`, r.reason?.message || r.reason);
    }
  });
});
