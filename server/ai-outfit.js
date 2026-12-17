/**
 * AI 需求匹配管家：对话说明需求 → 返回可点击的靠谱管家主页/联系。
 * 环境变量：AI_API_KEY / AI_API_BASE / AI_MODEL / AI_ENABLE_THINKING
 */

const OCCASIONS = [
  { key: "通勤", tip: "干净利落" },
  { key: "面试", tip: "正式稳重" },
  { key: "约会", tip: "柔和有记忆点" },
  { key: "休闲", tip: "舒适自然" },
];

const QUICK_PROMPTS = [
  "帮我找附近衣橱整理管家",
  "需要上门穿搭建议",
  "找形象管理顾问",
];

const CATEGORY_ALIAS = [
  { cat: "衣橱管理", keys: /衣橱|收纳|整理|断舍离|衣柜|换季|叠放/ },
  { cat: "资深形象", keys: /形象|造型|穿搭顾问|形象管理|气质|搭配|穿搭/ },
];

function detectCategory(text) {
  const t = String(text || "");
  for (const row of CATEGORY_ALIAS) {
    if (row.keys.test(t)) return row.cat;
  }
  return "";
}

function stripJsonFence(text) {
  const raw = String(text || "").trim();
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return (fenced ? fenced[1] : raw).trim();
}

function publicButler(m, reason) {
  return {
    id: `butler_${m.id}`,
    merchant_id: m.id,
    user_id: m.user_id || null,
    name: m.name || "认证管家",
    title: m.title || "上门管家",
    category: m.category || "服务",
    info: m.info || "",
    city: m.city || "",
    address: m.address || "",
    image_url: m.image_url || "",
    distance_km: m.distance_km != null ? Number(m.distance_km) : null,
    service_radius_km: m.service_radius_km != null ? Number(m.service_radius_km) : null,
    reason: reason || "符合你的需求，且在服务半径内",
    profile_url: `/pages/merchant-works.html?id=${m.id}`,
    reviews_url: `/pages/merchant-reviews.html?id=${m.id}`,
    actions: [
      { label: "查看主页", href: `/pages/merchant-works.html?id=${m.id}` },
      { label: "用户评价", href: `/pages/merchant-reviews.html?id=${m.id}` },
      { label: "立即联系", action: "consult", merchant_id: m.id },
    ],
  };
}

function scoreButler(m, needText, preferCat) {
  let score = 0;
  const blob = `${m.name || ""}${m.title || ""}${m.category || ""}${m.info || ""}`;
  if (preferCat && m.category === preferCat) score += 8;
  if (/衣橱|收纳/.test(needText) && /衣橱|收纳|整理/.test(blob)) score += 4;
  if (/形象|穿搭|搭配/.test(needText) && /形象|穿搭|造型|搭配/.test(blob)) score += 3;
  if (m.distance_km != null) score += Math.max(0, 6 - Number(m.distance_km) / 5);
  else score += 1;
  if (m.user_id) score += 2; // 能私聊联系
  return score;
}

function buildReason(m, needText, preferCat, score) {
  const bits = [];
  const blob = `${m.title || ""}${m.category || ""}${m.info || ""}`;
  const hitNeed =
    (/衣橱|收纳|整理/.test(needText) && /衣橱|收纳|整理/.test(blob)) ||
    (/形象|穿搭|搭配|造型|面试|开会|出游/.test(needText) && /形象|穿搭|搭配|造型/.test(blob));
  if (hitNeed) bits.push(`擅长${m.title || m.category || "相关服务"}`);
  else if (preferCat && m.category === preferCat) bits.push(`与你选的「${preferCat}」一致`);
  if (m.distance_km != null) bits.push(`距你 ${m.distance_km}km`);
  if (m.service_radius_km != null && m.distance_km != null && m.distance_km <= m.service_radius_km)
    bits.push(`在服务半径 ${m.service_radius_km}km 内`);
  if (m.user_id) bits.push("可在线沟通");
  if (!bits.length) bits.push("综合匹配度靠前");
  else if (score >= 8) bits.push("匹配度高");
  return bits.join(" · ");
}

/**
 * 生成可解释的打分依据：每个因子「命中没有、贡献多少分、为什么」，
 * 让用户和答辩时都能看到「凭什么推这个人」。
 */
function buildBreakdown(m, needText, preferCat, score) {
  const blob = `${m.name || ""}${m.title || ""}${m.category || ""}${m.info || ""}`;
  const items = [];

  // 类别匹配
  if (preferCat && m.category === preferCat) {
    items.push({ label: `类型匹配「${preferCat}」`, score: 8, hit: true });
  } else if (preferCat) {
    items.push({ label: `类型非「${preferCat}」`, score: 0, hit: false });
  }

  // 需求关键词命中
  if (/衣橱|收纳/.test(needText)) {
    const hit = /衣橱|收纳|整理/.test(blob);
    items.push({ label: hit ? "擅长衣橱收纳" : "衣橱收纳不符", score: hit ? 4 : 0, hit });
  }
  if (/形象|穿搭|搭配/.test(needText)) {
    const hit = /形象|穿搭|造型|搭配/.test(blob);
    items.push({ label: hit ? "擅长形象穿搭" : "形象穿搭不符", score: hit ? 3 : 0, hit });
  }

  // 距离
  if (m.distance_km != null) {
    const distScore = Math.max(0, Math.round((6 - Number(m.distance_km) / 5) * 10) / 10);
    items.push({ label: `距你 ${m.distance_km}km`, score: distScore, hit: true });
  } else {
    items.push({ label: "距离未知", score: 1, hit: false });
  }

  // 可联系
  items.push({
    label: m.user_id ? "可在线沟通" : "暂无在线账号",
    score: m.user_id ? 2 : 0,
    hit: Boolean(m.user_id),
  });

  // 半径
  const inRadius =
    m.service_radius_km != null && m.distance_km != null
      ? Number(m.distance_km) <= Number(m.service_radius_km)
      : null;

  return {
    total: Math.round(Number(score) * 10) / 10,
    in_radius: inRadius,
    service_radius_km: m.service_radius_km != null ? Number(m.service_radius_km) : null,
    items,
  };
}

function rankButlers(merchants, needText, preferCat, limit = 3) {
  return [...(merchants || [])]
    .map((m) => ({
      m,
      score: scoreButler(m, needText, preferCat),
    }))
    .sort((a, b) => b.score - a.score || (a.m.distance_km ?? 999) - (b.m.distance_km ?? 999))
    .slice(0, limit)
    .map(({ m, score }) => {
      const b = publicButler(m, buildReason(m, needText, preferCat, score));
      b.breakdown = buildBreakdown(m, needText, preferCat, score);
      return b;
    });
}

function hydrateButlersByIds(ids, merchants, reasons = {}, needText = "", preferCat = "") {
  const byId = new Map((merchants || []).map((m) => [Number(m.id), m]));
  const out = [];
  for (const rawId of ids || []) {
    const m = byId.get(Number(rawId));
    if (!m) continue;
    const score = scoreButler(m, needText, preferCat);
    const b = publicButler(
      m,
      reasons[String(m.id)] || reasons[m.id] || buildReason(m, needText, preferCat, score)
    );
    b.breakdown = buildBreakdown(m, needText, preferCat, score);
    b.picked_by = "ai";
    out.push(b);
    if (out.length >= 3) break;
  }
  return out;
}

async function callMatchLlm({ message, history, merchants, wardrobeCount, profile, hasGeo, selectedClothes }) {
  const apiKey = process.env.AI_API_KEY || process.env.DASHSCOPE_API_KEY || "";
  if (!apiKey) return null;

  const base = (process.env.AI_API_BASE || "https://dashscope.aliyuncs.com/compatible-mode/v1").replace(
    /\/$/,
    ""
  );
  const model = process.env.AI_MODEL || "qwen-plus";
  const enableThinking =
    String(process.env.AI_ENABLE_THINKING || "false").toLowerCase() === "true";

  const brief = (merchants || []).slice(0, 20).map((m) => ({
    id: m.id,
    name: m.name,
    category: m.category,
    title: m.title,
    city: m.city,
    distance_km: m.distance_km,
    info: String(m.info || "").slice(0, 80),
    can_chat: Boolean(m.user_id),
  }));

  const system = `你是「衣境」里的对话顾问。用户说什么，你就按这句话自然回复，可以打招呼、闲聊、追问细节，不要背固定稿。
规则：
1. 先听懂这句话再答。问好就问好，闲聊就闲聊，不要每句都逼用户找管家。
2. 只有用户明确想找人、上门、整理衣橱、穿搭顾问、形象顾问、推荐管家时，才从候选列表里选人。
3. 选人只能用候选 id，禁止虚构。优先类型匹配、距离近、can_chat=true。闲聊时 merchant_ids 必须是 []。
4. 若用户选了衣服，回复里要接得上这些衣服，不要装作没看见。
5. 本产品只做衣服搭配与衣橱服务，不要主动推荐化妆/妆造。
6. 口语、简短，像真人。必须返回严格 JSON（不要 markdown）：
{"reply":"针对用户这句话的回复","merchant_ids":[],"reasons":{},"quick_replies":["可点的短句"]}
merchant_ids 最多 3 个；quick_replies 最多 4 条。`;

  const context = {
    has_location: Boolean(hasGeo),
    wardrobe_count: wardrobeCount || 0,
    profile: profile
      ? { body_shape: profile.body_shape, skin_tone: profile.skin_tone }
      : null,
    candidates: brief,
    selected_clothes: (selectedClothes || []).slice(0, 12),
  };

  const messages = [
    { role: "system", content: system },
    {
      role: "user",
      content: `【候选管家与用户侧信息】\n${JSON.stringify(context)}\n请据此匹配。`,
    },
    {
      role: "assistant",
      content: JSON.stringify({
        reply: "在的，你想聊什么，或是想找什么样的管家，直接说就行。",
        merchant_ids: [],
        reasons: {},
        quick_replies: QUICK_PROMPTS.slice(0, 3),
      }),
    },
  ];

  for (const h of Array.isArray(history) ? history.slice(-8) : []) {
    const role = h.role === "assistant" ? "assistant" : "user";
    const content = String(h.content || "").trim().slice(0, 800);
    if (content) messages.push({ role, content });
  }
  messages.push({ role: "user", content: String(message || "").trim().slice(0, 500) });

  const resp = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      temperature: 0.7,
      enable_thinking: enableThinking,
      messages,
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => "");
    throw new Error(`AI 接口失败 ${resp.status}: ${errText.slice(0, 200)}`);
  }
  const data = await resp.json();
  const msg = data?.choices?.[0]?.message || {};
  const content = msg.content || msg.reasoning_content || "";
  if (!content) throw new Error("AI 返回为空");
  try {
    return JSON.parse(stripJsonFence(content));
  } catch (_) {
    return { reply: String(content).replace(/```/g, "").trim().slice(0, 800), merchant_ids: [], quick_replies: [] };
  }
}

function wantsButler(text) {
  return /管家|推荐|上门|预约|整理|收纳|形象|穿搭|搭配|找人|帮我找|匹配|穿这|穿着/.test(String(text || ""));
}

function chatFallback(message) {
  const t = String(message || "").trim();
  if (/你好|您好|嗨|哈喽|在吗|早上好|晚上好|hello|hi/i.test(t)) {
    return "你好，我在。想聊天可以直接说，想找附近管家也可以，比如整理衣橱、穿搭建议。";
  }
  if (/谢谢|感谢/.test(t)) return "不客气。还要找人的话，直接说你要什么样的管家。";
  if (/你是谁|你叫什么|你能做|干什么/.test(t)) {
    return "我是衣境顾问。你说什么我按什么回，需要时再按你的话匹配附近管家主页。";
  }
  return `我听到了：「${t.slice(0, 40)}」。你接着说就行；如果是想找管家，告诉我要整理衣橱还是穿搭形象方面的。`;
}

function ruleMatchReply({ message, merchants, hasGeo, wardrobeCount }) {
  const preferCat = detectCategory(message);
  const butlers = rankButlers(merchants, message, preferCat, 3);

  if (!hasGeo) {
    return {
      mode: "need_geo",
      reply:
        "先定位或手动选点，我才能按服务半径给你匹配附近靠谱管家。衣橱里有多少件，点底部「我的衣橱」查看。",
      butlers: [],
      quick_replies: ["帮我找附近衣橱整理管家", "需要上门穿搭建议", "找形象管理顾问"],
    };
  }

  if (!butlers.length) {
    return {
      mode: "empty",
      reply: preferCat
        ? `附近暂时没有「${preferCat}」类管家。可以换个需求，或先到「我的衣橱」看已有衣服。`
        : "附近暂未匹配到管家。确认已定位后重试。",
      butlers: [],
      quick_replies: ["找形象管理顾问", "需要上门穿搭建议", "帮我找附近衣橱整理管家"],
    };
  }

  const names = butlers.map((b) => b.name).join("、");
  const modes = process.env.AI_API_KEY || process.env.DASHSCOPE_API_KEY ? "rule_fallback" : "rule";
  return {
    mode: modes,
    reply: preferCat
      ? `按「${preferCat}」和距离，为你匹配到：${names}。点卡片可看主页与评价，确认后立刻联系。${
          wardrobeCount ? `你衣橱里已有 ${wardrobeCount} 件，沟通时可让管家参考。` : ""
        }`
      : `已按距离为你筛出靠谱管家：${names}。点开主页看看作品，合适就直接联系。`,
    butlers,
    basis: {
      basis_text:
        "候选仅取【已上架、且服务半径覆盖你当前位置】的管家；排序依据：类型匹配 > 需求关键词 > 距离由近到远 > 可在线沟通。每张卡片下方列出实际得分。",
      factors: ["服务半径过滤", "类型匹配", "需求关键词", "距离由近到远", "可在线沟通"],
    },
    quick_replies: ["再换一批更近的", "需要上门穿搭建议", "找形象管理顾问"],
  };
}

async function chatOutfit(input) {
  const message = String(input.message || "").trim();
  const history = input.history || [];
  const merchants = input.merchants || [];
  const hasGeo = Boolean(input.hasGeo);
  const wardrobeCount = Number(input.wardrobeCount || 0);
  const profile = input.profile || null;

  if (!message) {
    return {
      mode: "idle",
      reply: "说一下你的需求，例如「附近上门整理衣橱」，我直接匹配可联系的管家主页。",
      butlers: [],
      quick_replies: QUICK_PROMPTS,
    };
  }

  let mode = "rule";
  let parsed = null;
  let aiError = null;
  const selectedClothes = input.selectedClothes || [];

  try {
    parsed = await callMatchLlm({
      message,
      history,
      merchants,
      wardrobeCount,
      profile,
      hasGeo,
      selectedClothes,
    });
    if (parsed?.reply) mode = "ai";
  } catch (e) {
    aiError = e.message || String(e);
    console.warn("[ai-outfit] match fallback:", aiError);
  }

  if (parsed?.reply) {
    const preferCat = detectCategory(message);
    const butlers = hydrateButlersByIds(
      parsed.merchant_ids,
      merchants,
      parsed.reasons || {},
      message,
      preferCat
    );
    return {
      mode,
      reply: String(parsed.reply).slice(0, 800),
      butlers,
      recommendations: [],
      basis: butlers.length
        ? {
            basis_text: "候选仅取【已上架、且服务半径覆盖你当前位置】的管家；排序依据：类型匹配 > 需求关键词 > 距离由近到远 > 可在线沟通。每张卡片下方列出实际得分。",
            factors: [
              "服务半径过滤",
              "类型匹配",
              "需求关键词",
              "距离由近到远",
              "可在线沟通",
            ],
          }
        : null,
      quick_replies: Array.isArray(parsed.quick_replies)
        ? parsed.quick_replies.map(String).filter((t) => !/发布|化妆|妆造/.test(t)).slice(0, 4)
        : [],
      ai_error: aiError,
    };
  }

  if (!wantsButler(message)) {
    return {
      mode: "chat",
      reply: chatFallback(message),
      butlers: [],
      recommendations: [],
      quick_replies: [],
      ai_error: aiError,
    };
  }

  const fallback = ruleMatchReply({ message, merchants, hasGeo, wardrobeCount });
  fallback.ai_error = aiError;
  fallback.recommendations = [];
  return fallback;
}

/** 旧版一键搭配：转为「按场合找衣橱管家」 */
async function generateOutfitPlan(input) {
  const occasion = String(input.occasion || "通勤").trim() || "通勤";
  const chat = await chatOutfit({
    message: `${occasion}场合，帮我匹配衣橱管理管家`,
    merchants: input.merchants || [],
    hasGeo: input.hasGeo,
    wardrobeCount: (input.clothes || []).length,
    profile: input.profile,
    history: [],
  });
  return {
    mode: chat.mode,
    occasion,
    season: input.season || "不限",
    outfits: [],
    butlers: chat.butlers || [],
    butler_hint: chat.reply,
    ai_error: chat.ai_error,
  };
}

async function callTextLlm({ system, userText, history = [] }) {
  const apiKey = process.env.AI_API_KEY || process.env.DASHSCOPE_API_KEY || "";
  if (!apiKey) return null;

  const base = (process.env.AI_API_BASE || "https://dashscope.aliyuncs.com/compatible-mode/v1").replace(
    /\/$/,
    ""
  );
  const model = process.env.AI_MODEL || "qwen-plus";
  const enableThinking =
    String(process.env.AI_ENABLE_THINKING || "false").toLowerCase() === "true";

  const messages = [{ role: "system", content: system }];
  for (const h of Array.isArray(history) ? history.slice(-10) : []) {
    const role = h.role === "assistant" ? "assistant" : "user";
    const content = String(h.content || "").trim().slice(0, 600);
    if (content) messages.push({ role, content });
  }
  messages.push({ role: "user", content: String(userText || "").trim().slice(0, 600) });

  const resp = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      temperature: 0.7,
      enable_thinking: enableThinking,
      messages,
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!resp.ok) {
    const errText = await resp.text().catch(() => "");
    throw new Error(`AI 代回失败 ${resp.status}: ${errText.slice(0, 160)}`);
  }
  const data = await resp.json();
  const msg = data?.choices?.[0]?.message || {};
  return String(msg.content || msg.reasoning_content || "").trim();
}

function fallbackButlerReply({ message, butler }) {
  const t = String(message || "").trim();
  const name = butler?.name || "这边";
  if (/价格|多少钱|费用|收费|报价|预算|便宜|贵/.test(t)) {
    return "价格要看具体服务内容和时长，衣橱整理和穿搭咨询收费不一样。你先说下大概需求，我给你按情况估个价，谈妥后再下单付款～";
  }
  if (/什么时候|时间|档期|哪天|几点|多久|方便吗/.test(t)) {
    return "时间我可以再确认一下。你先告诉我希望哪天、大概上午还是下午，我看下能不能安排。";
  }
  if (/衣橱|收纳|整理|断舍离|换季/.test(t)) {
    return "可以的，衣橱整理我会先看衣服数量和柜子结构，再按换季、常用、待处理分类。你方便拍几张柜子照片吗？我先帮你估一下工作量。";
  }
  if (/穿搭|形象|搭配|面试|约会|通勤|风格/.test(t)) {
    return "没问题。你告诉我是什么场合、想偏正式还是休闲，也可以从衣橱里选几件发我，我先按你现有衣服给搭配思路。";
  }
  if (/你好|您好|嗨|哈喽|在吗|hi|hello/i.test(t)) {
    return `在的，我是${name}。你想先了解服务内容、价格，还是直接说下具体需求？我看到就回你。`;
  }
  return `收到，你说的「${t.slice(0, 40)}」我看到了。你再补充下场合、衣服数量或服务时间，我按你的情况给你具体建议。`;
}

async function generateButlerChatReply({ message, history = [], butler = null }) {
  const name = butler?.name || "管家";
  const title = butler?.title || "上门管家";
  const category = butler?.category || "衣橱管理";
  const info = String(butler?.info || "").slice(0, 120);
  const system = `你现在在「衣境」的私聊窗口里，替一位暂时不在线的${title}回复用户。
管家信息：姓名${name}；类型${category}；服务说明${info || "上门衣物整理与穿搭建议"}。
要求：
1. 像真人管家一样口语、简短、自然，1～4句话，不要客套堆砌。
2. 不要说自己是 AI、代管、机器人，也不要说“管家不在”；以管家本人身份回复。
3. 只回答用户的服务咨询；不知道的信息不要编造，可以追问场合、衣服数量、时间、预算等细节。
4. 涉及价格只说按服务内容和时长报价，谈妥后再下单；不要承诺具体日期或订单。
5. 如果用户打招呼就自然回应，不要每次都硬推服务。
直接输出回复文本，不要 JSON、不要解释。`;

  let reply = "";
  try {
    reply = await callTextLlm({ system, userText: message, history });
  } catch (e) {
    console.warn("[butler-ai-reply] fallback:", e.message || e);
  }
  if (!reply) {
    return { reply: fallbackButlerReply({ message, butler }), mode: "rule" };
  }
  return { reply: reply.replace(/^["“]|["”]$/g, "").slice(0, 500), mode: "ai" };
}

module.exports = {
  OCCASIONS,
  QUICK_PROMPTS,
  generateOutfitPlan,
  chatOutfit,
  generateButlerChatReply,
  detectCategory,
  rankButlers,
};
