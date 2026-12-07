/**
 * 清理「没有真实手机号身份」的用户/管家及其发布内容。
 * 保留：合法 11 位手机号用户、超管 17334358674
 */
const KEEP_ADMIN = "17334358674";
const DEMO_PHONES = new Set(["13800000000"]);
/** 明确无身份/测试号的管家昵称（如 AI 推荐里的茜茜、22） */
const BAD_NICKNAMES = new Set(["茜茜", "22", "3434", "演示用户"]);

function isRealPhone(account) {
  return /^1[3-9]\d{9}$/.test(String(account || "").trim());
}

async function safe(pool, sql, params = []) {
  try {
    const [r] = await pool.query(sql, params);
    return r.affectedRows || 0;
  } catch (e) {
    if (e.code === "ER_NO_SUCH_TABLE" || e.code === "ER_BAD_FIELD_ERROR") return 0;
    throw e;
  }
}

async function cleanInvalidIdentity(pool) {
  const [users] = await pool.query(
    "SELECT id, nickname, account, is_merchant, is_admin FROM users"
  );
  const badUsers = users.filter((u) => {
    const acc = String(u.account || "").trim();
    const nick = String(u.nickname || "").trim();
    if (acc === KEEP_ADMIN) return false;
    if (DEMO_PHONES.has(acc) || BAD_NICKNAMES.has(nick)) return true;
    if (Number(u.is_admin) === 1 && isRealPhone(acc)) return false;
    return !isRealPhone(acc);
  });
  const badIds = badUsers.map((u) => Number(u.id));

  // 管家名片挂了不存在用户、坏账号用户，或名片名就是无身份测试号 → 一并删
  const [merchants] = await pool.query("SELECT id, user_id, name FROM merchants");
  const userIdSet = new Set(users.map((u) => Number(u.id)));
  const badMerchantIds = merchants
    .filter((m) => {
      const uid = Number(m.user_id);
      const name = String(m.name || "").trim();
      if (BAD_NICKNAMES.has(name)) return true;
      if (!uid || !userIdSet.has(uid)) return true;
      return badIds.includes(uid);
    })
    .map((m) => Number(m.id));

  const summary = {
    deletedUsers: badUsers.map((u) => ({
      id: u.id,
      nickname: u.nickname,
      account: u.account,
    })),
    deletedMerchants: merchants
      .filter((m) => badMerchantIds.includes(Number(m.id)))
      .map((m) => ({ id: m.id, user_id: m.user_id, name: m.name })),
    affectedRows: 0,
  };

  if (!badIds.length && !badMerchantIds.length) return summary;

  const uPh = badIds.length ? badIds.map(() => "?").join(",") : null;
  const mPh = badMerchantIds.length ? badMerchantIds.map(() => "?").join(",") : null;
  let n = 0;

  if (uPh) {
    n += await safe(
      pool,
      `DELETE pl FROM post_likes pl
       LEFT JOIN posts p ON p.id=pl.post_id
       WHERE pl.user_id IN (${uPh}) OR p.user_id IN (${uPh})`,
      [...badIds, ...badIds]
    );
    n += await safe(
      pool,
      `DELETE pf FROM post_favorites pf
       LEFT JOIN posts p ON p.id=pf.post_id
       WHERE pf.user_id IN (${uPh}) OR p.user_id IN (${uPh})`,
      [...badIds, ...badIds]
    );
    n += await safe(
      pool,
      `DELETE pc FROM post_comments pc
       LEFT JOIN posts p ON p.id=pc.post_id
       WHERE pc.user_id IN (${uPh}) OR p.user_id IN (${uPh})`,
      [...badIds, ...badIds]
    );
    n += await safe(pool, `DELETE FROM posts WHERE user_id IN (${uPh})`, badIds);
  }

  if (mPh) {
    n += await safe(
      pool,
      `DELETE FROM merchant_works WHERE merchant_id IN (${mPh})`,
      badMerchantIds
    );
    n += await safe(
      pool,
      `DELETE FROM merchant_reviews WHERE merchant_id IN (${mPh})`,
      badMerchantIds
    );
    n += await safe(pool, `DELETE FROM merchants WHERE id IN (${mPh})`, badMerchantIds);
  }

  if (uPh) {
    n += await safe(
      pool,
      `DELETE m FROM messages m
       INNER JOIN conversations cv ON cv.id=m.conversation_id
       WHERE cv.user_a IN (${uPh}) OR cv.user_b IN (${uPh}) OR m.sender_id IN (${uPh})`,
      [...badIds, ...badIds, ...badIds]
    );
    n += await safe(
      pool,
      `DELETE FROM conversations WHERE user_a IN (${uPh}) OR user_b IN (${uPh})`,
      [...badIds, ...badIds]
    );
    n += await safe(
      pool,
      `DELETE FROM follows WHERE follower_id IN (${uPh}) OR following_id IN (${uPh})`,
      [...badIds, ...badIds]
    );
    n += await safe(pool, `DELETE FROM clothes WHERE user_id IN (${uPh})`, badIds);
    n += await safe(pool, `DELETE FROM user_profiles WHERE user_id IN (${uPh})`, badIds);
    n += await safe(pool, `DELETE FROM user_addresses WHERE user_id IN (${uPh})`, badIds);
    n += await safe(pool, `DELETE FROM analysis_records WHERE user_id IN (${uPh})`, badIds);
    n += await safe(pool, `DELETE FROM user_roles WHERE user_id IN (${uPh})`, badIds);
    n += await safe(pool, `DELETE FROM ai_chat_messages WHERE user_id IN (${uPh})`, badIds);
    n += await safe(pool, `DELETE FROM ai_chat_sessions WHERE user_id IN (${uPh})`, badIds);
    n += await safe(pool, `DELETE FROM users WHERE id IN (${uPh})`, badIds);
  }

  summary.affectedRows = n;
  return summary;
}

module.exports = { cleanInvalidIdentity, isRealPhone, KEEP_ADMIN };
