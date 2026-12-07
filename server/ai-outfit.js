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
  "需要上门妆造化妆",
  "找形象管理顾问",
  "发布衣橱需求",
];

const CATEGORY_ALIAS = [
  { cat: "衣橱管理", keys: /衣橱|收纳|整理|断舍离|衣柜|换季|叠放/ },
  { cat: "妆造管理", keys: /妆造|化妆|妆容|彩妆|跟妆/ },
  { cat: "资深形象", keys: /形象|造型|穿搭顾问|形象管理|气质/ },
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
    image_url: m.image_url || "/assets/merchants/butler1.jpg",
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
  if (/妆|化妆/.test(needText) && /妆|化妆/.test(blob)) score += 4;
  if (/形象|穿搭/.test(needText) && /形象|穿搭|造型/.test(blob)) score += 3;
  if (m.distance_km != null) score += Math.max(0, 6 - Number(m.distance_km) / 5);
  else score += 1;
  if (m.user_id) score += 2; // 能私聊联系
  return score;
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
      const bits = [];
      if (preferCat && m.category === preferCat) bits.push(`擅长「${preferCat}」`);
      if (m.distance_km != null) bits.push(`距你约 ${m.distance_km}km`);
      if (m.city) bits.push(m.city);
      bits.push(score >= 8 ? "匹配度高" : "可供参考");
      return publicButler(m, bits.join(" · "));
    });
}

function hydrateButlersByIds(ids, merchants, reasons = {}) {
  const byId = new Map((merchants || []).map((m) => [Number(m.id), m]));
  const out = [];
  for (const rawId of ids || []) {
    const m = byId.get(Number(rawId));
    if (!m) continue;
    out.push(publicButler(m, reasons[String(m.id)] || reasons[m.id] || "AI 根据你的需求推荐"));
    if (out.length >= 3) break;
  }
  return out;
}

async function callMatchLlm({ message, history, merchants, wardrobeCount, profile, hasGeo }) {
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

  const system = `你是「衣境」平台的管家匹配助手。根据用户需求，从候选管家列表里挑选靠谱人选。
规则：
1. 只能从给定候选管家里选，禁止虚构。
2. 优先：服务类型匹配、距离近、可私聊联系（can_chat=true）。
3. 用口语简短中文回复；引导用户点卡片查看主页或立即联系。
4. 若用户要「发布衣橱」，告诉他点「发布衣橱」按钮发需求，管家更容易接单。
5. 必须返回严格 JSON（不要 markdown）：
{"reply":"回复文案","merchant_ids":[1,2],"reasons":{"1":"推荐理由"},"quick_replies":["短句"]}
6. merchant_ids 最多 3 个；没有合适人选时给空数组并说明原因（如未定位、附近无人）。
7. quick_replies 最多 4 条。`;

  const context = {
    has_location: Boolean(hasGeo),
    wardrobe_count: wardrobeCount || 0,
    profile: profile
      ? { body_shape: profile.body_shape, skin_tone: profile.skin_tone }
      : null,
    candidates: brief,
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
        reply: "好的，把你的需求告诉我，例如「附近上门整理衣橱」。",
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
      temperature: 0.45,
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
  return JSON.parse(stripJsonFence(content));
}

function ruleMatchReply({ message, merchants, hasGeo, wardrobeCount }) {
  const preferCat = detectCategory(message);
  const butlers = rankButlers(merchants, message, preferCat, 3);

  if (!hasGeo) {
    return {
      mode: "need_geo",
      reply:
        "先定位或手动选点，我才能按服务半径给你匹配附近靠谱管家。也可以先点「发布衣橱」把需求发出来。",
      butlers: [],
      quick_replies: ["帮我找附近衣橱整理管家", "发布衣橱需求", "需要上门妆造化妆"],
      navigate: null,
      open_publish: /发布衣橱|发需求/.test(message),
    };
  }

  if (!butlers.length) {
    return {
      mode: "empty",
      reply: preferCat
        ? `附近暂时没有「${preferCat}」类管家。可换个需求描述，或先发布衣橱需求等管家来接。`
        : "附近暂未匹配到管家。确认已定位后重试，或发布衣橱需求让管家看到你。",
      butlers: [],
      quick_replies: ["发布衣橱需求", "找形象管理顾问", "需要上门妆造化妆"],
      open_publish: /发布衣橱|发需求/.test(message),
    };
  }

  const names = butlers.map((b) => b.name).join("、");
  return {
    mode: process.env.AI_API_KEY || process.env.DASHSCOPE_API_KEY ? "rule_fallback" : "rule",
    reply: preferCat
      ? `按「${preferCat}」和距离，为你匹配到：${names}。点卡片可看主页与评价，确认后立刻联系。${
          wardrobeCount ? `你衣橱里已有 ${wardrobeCount} 件，沟通时可让管家参考。` : ""
        }`
      : `已按距离为你筛出靠谱管家：${names}。点开主页看看作品，合适就直接联系。`,
    butlers,
    quick_replies: ["发布衣橱需求", "再换一批更近的", "需要上门妆造化妆"],
    open_publish: /发布衣橱|发需求/.test(message),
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

  if (/发布衣橱|发衣橱|发需求/.test(message)) {
    return {
      mode: "publish",
      reply:
        "好，去发布衣橱需求吧。写清位置与期望（整理/妆造/形象），发布后管家更容易找到你；发完回来我还能继续帮你匹配联系。",
      butlers: [],
      quick_replies: ["帮我找附近衣橱整理管家", "需要上门妆造化妆"],
      open_publish: true,
      navigate: "/pages/publish.html?from=ai-wardrobe",
    };
  }

  let mode = "rule";
  let parsed = null;
  let aiError = null;

  try {
    parsed = await callMatchLlm({
      message,
      history,
      merchants,
      wardrobeCount,
      profile,
      hasGeo,
    });
    if (parsed?.reply) mode = "ai";
  } catch (e) {
    aiError = e.message || String(e);
    console.warn("[ai-outfit] match fallback:", aiError);
  }

  if (parsed?.reply) {
    let butlers = hydrateButlersByIds(parsed.merchant_ids, merchants, parsed.reasons || {});
    if (!butlers.length && merchants.length && hasGeo) {
      butlers = rankButlers(merchants, message, detectCategory(message), 3);
    }
    return {
      mode,
      reply: String(parsed.reply).slice(0, 800),
      butlers,
      recommendations: [], // 兼容旧前端字段
      quick_replies: Array.isArray(parsed.quick_replies)
        ? parsed.quick_replies.map(String).slice(0, 4)
        : QUICK_PROMPTS.slice(0, 3),
      open_publish: /发布衣橱|发需求/.test(message + (parsed.reply || "")),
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

module.exports = {
  OCCASIONS,
  QUICK_PROMPTS,
  generateOutfitPlan,
  chatOutfit,
  detectCategory,
  rankButlers,
};
