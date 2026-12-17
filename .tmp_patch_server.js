const fs = require("fs");
const p = "server/index.js";
let s = fs.readFileSync(p, "utf8").replace(/\r
/g, "
");
const beforeLines = s.split("
").length;

function replaceOnce(from, to, label) {
  const first = s.indexOf(from);
  if (first < 0) throw new Error("NOT_FOUND: " + label);
  if (s.indexOf(from, first + 1) >= 0) throw new Error("NOT_UNIQUE: " + label);
  s = s.slice(0, first) + to + s.slice(first + from.length);
}

replaceOnce(
  `  generateOutfitPlan,
  chatOutfit,
} = require("./ai-outfit");`,
  `  generateOutfitPlan,
  chatOutfit,
  generateButlerChatReply,
} = require("./ai-outfit");`,
  "require"
);

replaceOnce(
  `let postModerationReady = false;
async function ensurePostModerationColumns() {`,
  `let butlerOnlineReady = false;
async function ensureButlerOnlineColumn() {
  if (butlerOnlineReady) return;
  const add = async (sql) => {
    try {
      await pool.query(sql);
    } catch (e) {
      if (e.code !== "ER_DUP_FIELDNAME" && e.errno !== 1060) throw e;
    }
  };
  await add("ALTER TABLE merchants ADD COLUMN is_online TINYINT NOT NULL DEFAULT 0 AFTER status");
  await add("ALTER TABLE merchants ADD COLUMN ai_reply_enabled TINYINT NOT NULL DEFAULT 1 AFTER is_online");
  butlerOnlineReady = true;
}

async function getMerchantByUserId(userId) {
  await ensureButlerOnlineColumn();
  const [rows] = await pool.query(
    \`SELECT id, user_id, name, title, category, info, is_online, ai_reply_enabled, status, updated_at
     FROM merchants WHERE user_id=? LIMIT 1\`,
    [userId]
  );
  return rows[0] || null;
}

function isButlerAiReplyOn(merchant) {
  return Number(merchant?.ai_reply_enabled) === 1 && Number(merchant?.is_online) !== 1;
}

async function butlerAiReplyForMessage({ convId, senderId, peerId, content, merchant }) {
  if (!merchant || !isButlerAiReplyOn(merchant)) return false;
  const [recent] = await pool.query(
    \`SELECT sender_id, content, msg_type FROM messages
     WHERE conversation_id=? ORDER BY id DESC LIMIT 12\`,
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
    \`INSERT INTO messages (conversation_id, sender_id, content, msg_type, is_read)
     VALUES (?, ?, ?, 'text', 0)\`,
    [convId, peerId, reply]
  );
  await pool.query("UPDATE conversations SET updated_at=NOW() WHERE id=?", [convId]);
  return true;
}

let postModerationReady = false;
async function ensurePostModerationColumns() {`,
  "helpers"
);

replaceOnce(
  `    if (!rows.length) return fail(res, "未找到管家资料");
    ok(res, rows[0]);
  } catch (e) {
    fail(res, "获取管家资料失败");
  }
});

app.put("/api/merchant/location", async (req, res) => {`,
  `    if (!rows.length) return fail(res, "未找到管家资料");
    const online = await getMerchantByUserId(user.id);
    ok(res, {
      ...rows[0],
      is_online: Number(online?.is_online || 0) === 1,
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

    const nextOnline = req.body?.is_online == null
      ? Number(merchant.is_online) === 1
      : Number(req.body.is_online) === 1;
    const nextAi = req.body?.ai_reply_enabled == null
      ? Number(merchant.ai_reply_enabled) === 1
      : Number(req.body.ai_reply_enabled) === 1;

    await pool.query(
      "UPDATE merchants SET is_online=?, ai_reply_enabled=? WHERE user_id=?",
      [nextOnline ? 1 : 0, nextAi ? 1 : 0, user.id]
    );
    ok(
      res,
      { is_online: nextOnline, ai_reply_enabled: nextAi, auto_reply: !nextOnline && nextAi },
      nextOnline ? "已切换为在线" : "已切换为离线，离线咨询将由 AI 代回"
    );
  } catch (e) {
    console.error(e);
    fail(res, "更新在线状态失败");
  }
});

app.put("/api/merchant/location", async (req, res) => {`,
  "merchant routes"
);

replaceOnce(
  `      \`SELECT c.*,
        CASE WHEN c.user_a=? THEN ub.nickname ELSE ua.nickname END AS peer_name,
        CASE WHEN c.user_a=? THEN ub.id ELSE ua.id END AS peer_id,
        CASE WHEN c.user_a=? THEN ub.avatar ELSE ua.avatar END AS peer_avatar,
        (SELECT content FROM messages m WHERE m.conversation_id=c.id ORDER BY id DESC LIMIT 1) AS last_message,`,
  `      \`SELECT c.*,
        CASE WHEN c.user_a=? THEN ub.nickname ELSE ua.nickname END AS peer_name,
        CASE WHEN c.user_a=? THEN ub.id ELSE ua.id END AS peer_id,
        CASE WHEN c.user_a=? THEN ub.avatar ELSE ua.avatar END AS peer_avatar,
        CASE WHEN c.merchant_id IS NOT NULL THEN 1 ELSE 0 END AS is_butler_chat,
        CASE WHEN c.merchant_id IS NOT NULL THEN m.is_online ELSE NULL END AS peer_is_online,
        CASE WHEN c.merchant_id IS NOT NULL THEN m.ai_reply_enabled ELSE NULL END AS peer_ai_reply_enabled,
        (SELECT content FROM messages m2 WHERE m2.conversation_id=c.id ORDER BY id DESC LIMIT 1) AS last_message,`,
  "conversation list select"
);

replaceOnce(
  `       FROM conversations c
       JOIN users ua ON ua.id=c.user_a
       JOIN users ub ON ub.id=c.user_b
       WHERE (c.user_a=? OR c.user_b=?)
         AND NOT EXISTS (`,
  `       FROM conversations c
       JOIN users ua ON ua.id=c.user_a
       JOIN users ub ON ub.id=c.user_b
       LEFT JOIN merchants m ON m.id=c.merchant_id
       WHERE (c.user_a=? OR c.user_b=?)
         AND NOT EXISTS (`,
  "conversation list join"
);

replaceOnce(
  `    const peer = peerRows[0] || null;

    // 跟「认证管家」聊天 → 可预约下单；跟普通人聊天 → 无预约条`,
  `    const peer = peerRows[0] || null;
    const peerMerchant = await getMerchantByUserId(peerId);

    // 跟「认证管家」聊天 → 可预约下单；跟普通人聊天 → 无预约条`,
  "conversation detail merchant"
);

replaceOnce(
  `      merchant: isButlerChat ? merchant : null,
      is_butler_chat: isButlerChat,
    });`,
  `      merchant: isButlerChat ? merchant : null,
      is_butler_chat: isButlerChat,
      peer_is_online: isButlerChat ? Number(peerMerchant?.is_online || 0) === 1 : null,
      peer_ai_reply_enabled: isButlerChat ? Number(peerMerchant?.ai_reply_enabled || 0) === 1 : null,
    });`,
  "conversation detail response"
);

replaceOnce(
  `    // 对方是管家时：仅对价格类问题自动回复（首句欢迎语在建会话时已发）
    const peerId = conv.user_a === user.id ? conv.user_b : conv.user_a;
    const [merchantRows] = await pool.query(
      "SELECT * FROM merchants WHERE user_id=? LIMIT 1",
      [peerId]
    );
    if (merchantRows.length && peerId !== user.id && msgType === "text") {
      const keywords = /价格|多少钱|费用|收费|报价|便宜|贵/;
      if (keywords.test(content)) {
        const reply =
          "关于价格：基础上门咨询一般 ¥99，深度衣橱整理约 ¥149-199。你说一下预算和服务时长，我们按你的情况定个合适报价，谈妥后再去下单付款。";
        await pool.query(
          \`INSERT INTO messages (conversation_id, sender_id, content, msg_type, is_read)
           VALUES (?, ?, ?, 'text', 0)\`,
          [convId, peerId, reply]
        );
        await pool.query("UPDATE conversations SET updated_at=NOW() WHERE id=?", [convId]);
      }
    }`,
  `    // 对方是不在线的管家且开启 AI 代回时，由 AI 以管家身份回复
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
    }`,
  "message auto reply"
);

replaceOnce(
  `  ensurePostModerationColumns(),
]).finally(() => {`,
  `  ensurePostModerationColumns(),
  ensureButlerOnlineColumn(),
]).finally(() => {`,
  "startup"
);

fs.writeFileSync(p, s);
const afterLines = s.split("
").length;
console.log("PATCH_OK", { beforeLines, afterLines });
