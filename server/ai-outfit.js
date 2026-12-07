/**
 * AI 穿搭顾问：对话问答 + 可点击推荐卡片。
 * 环境变量：AI_API_KEY / AI_API_BASE / AI_MODEL / AI_ENABLE_THINKING
 */

const OCCASIONS = [
  { key: "通勤", tip: "干净利落，少花哨" },
  { key: "面试", tip: "正式稳重，颜色克制" },
  { key: "约会", tip: "柔和有记忆点" },
  { key: "休闲", tip: "舒适自然" },
  { key: "运动", tip: "透气好动" },
  { key: "聚会", tip: "稍亮眼但不夸张" },
  { key: "正式场合", tip: "端庄完整" },
  { key: "换季出门", tip: "层次叠穿好脱" },
];

const QUICK_PROMPTS = [
  "明天面试穿什么",
  "周末约会怎么搭",
  "今天通勤推荐",
  "换季怎么叠穿",
  "帮我搭一套正式的",
];

const CAT_ROLE = {
  上衣: "top",
  裤子: "bottom",
  裤装: "bottom",
  裙子: "bottom",
  裙装: "bottom",
  外套: "outer",
  大衣: "outer",
  鞋子: "shoes",
  鞋履: "shoes",
  包包: "bag",
  包袋: "bag",
  配饰: "accessory",
  其他: "other",
};

function normalizeClothes(list = []) {
  return list.map((c) => ({
    id: c.id,
    name: c.name || "未命名",
    color: c.color || "",
    season: c.season || "四季",
    category: c.category_name || "其他",
    image: c.image || "",
    remark: c.remark || "",
    role: CAT_ROLE[c.category_name] || "other",
  }));
}

function seasonOk(itemSeason, want) {
  if (!want || want === "不限" || want === "四季") return true;
  const s = String(itemSeason || "四季");
  return s === "四季" || s.includes(want) || want.includes(s);
}

function pickOne(arr, used) {
  for (const it of arr) {
    if (!used.has(it.id)) {
      used.add(it.id);
      return it;
    }
  }
  return null;
}

function scoreItem(item, occasion, profile, preferColors) {
  let score = 1;
  const text = `${item.name}${item.color}${item.remark}${item.category}`;
  const occ = occasion || "";
  if (/面试|正式/.test(occ) && /黑|白|灰|蓝|藏青|米色|西装|衬衫|裤/.test(text)) score += 3;
  if (/约会|聚会/.test(occ) && /红|粉|杏|米|裙|柔|丝/.test(text)) score += 2;
  if (/运动/.test(occ) && /运动|卫衣|跑|裤|透气/.test(text)) score += 3;
  if (/通勤|休闲|换季/.test(occ) && /外套|大衣|针织|衬衫|裤/.test(text)) score += 1;
  if (preferColors.length) {
    const hit = preferColors.some((c) => item.color && item.color.includes(String(c).replace(/色$/, "")));
    if (hit) score += 2;
  }
  if (profile?.body_shape && /梨形|H型/.test(profile.body_shape) && /外套|直筒|A字/.test(text)) score += 1;
  return score;
}

function detectOccasion(text) {
  const t = String(text || "");
  for (const o of OCCASIONS) {
    if (t.includes(o.key)) return o.key;
  }
  if (/面试|入职|答辩/.test(t)) return "面试";
  if (/约会|见面|吃饭/.test(t)) return "约会";
  if (/运动|跑步|健身/.test(t)) return "运动";
  if (/聚会|婚礼|派对/.test(t)) return "聚会";
  if (/正式|商务|会议/.test(t)) return "正式场合";
  if (/换季|叠穿|降温/.test(t)) return "换季出门";
  if (/休闲|周末|逛街/.test(t)) return "休闲";
  if (/通勤|上班|公司/.test(t)) return "通勤";
  return "通勤";
}

function detectSeason(text) {
  const t = String(text || "");
  if (/春/.test(t)) return "春天";
  if (/夏|热/.test(t)) return "夏天";
  if (/秋/.test(t)) return "秋天";
  if (/冬|冷|降温/.test(t)) return "冬天";
  return "不限";
}

function publicItem(it) {
  return {
    id: it.id,
    name: it.name,
    color: it.color,
    season: it.season,
    category: it.category,
    image: it.image,
    role: it.role,
  };
}

function buildRuleOutfits({ clothes, occasion, season, profile, styleHints }) {
  const preferColors = [...(styleHints?.skin?.colors || []).slice(0, 6)].map(String);
  const pool = clothes
    .filter((c) => seasonOk(c.season, season))
    .map((c) => ({ ...c, _score: scoreItem(c, occasion, profile, preferColors) }))
    .sort((a, b) => b._score - a._score);

  const byRole = {
    top: pool.filter((c) => c.role === "top"),
    bottom: pool.filter((c) => c.role === "bottom"),
    outer: pool.filter((c) => c.role === "outer"),
    shoes: pool.filter((c) => c.role === "shoes"),
    bag: pool.filter((c) => c.role === "bag"),
    accessory: pool.filter((c) => c.role === "accessory"),
  };

  const outfits = [];
  const usedGlobal = new Set();
  const titles = ["主推搭配", "备选搭配", "轻松一搭"];

  for (let i = 0; i < 3; i++) {
    const used = new Set(usedGlobal);
    const items = [];
    const top = pickOne(byRole.top, used);
    const bottom = pickOne(byRole.bottom, used);
    if (top) items.push(top);
    if (bottom) items.push(bottom);
    if (/通勤|面试|正式|换季|约会|聚会/.test(occasion || "") || i === 0) {
      const outer = pickOne(byRole.outer, used);
      if (outer) items.push(outer);
    }
    const shoes = pickOne(byRole.shoes, used);
    if (shoes) items.push(shoes);
    if (i === 0) {
      const bag = pickOne(byRole.bag, used);
      const acc = pickOne(byRole.accessory, used);
      if (bag) items.push(bag);
      if (acc) items.push(acc);
    }
    if (!items.length) {
      pool
        .filter((c) => !used.has(c.id))
        .slice(0, 3)
        .forEach((c) => {
          used.add(c.id);
          items.push(c);
        });
    }
    if (!items.length) break;
    items.forEach((it) => usedGlobal.add(it.id));

    const colors = [...new Set(items.map((x) => x.color).filter(Boolean))];
    const avoid = (styleHints?.body?.avoid || []).slice(0, 3).join("、");
    outfits.push({
      title: titles[i] || `方案 ${i + 1}`,
      summary: `${occasion || "日常"}场景：突出${colors.slice(0, 2).join("、") || "基础色"}。`,
      reason: [
        profile?.body_shape ? `结合身型（${profile.body_shape}）` : "按场合选基础款",
        preferColors.length ? `参考色系：${preferColors.slice(0, 3).join("、")}` : null,
        avoid ? `尽量避开：${avoid}` : null,
        styleHints?.body?.tip || null,
      ]
        .filter(Boolean)
        .join("；"),
      items: items.map(publicItem),
      tip: OCCASIONS.find((o) => o.key === occasion)?.tip || "试穿看合身；需要可约管家上门。",
    });
  }
  return outfits;
}

function stripJsonFence(text) {
  const raw = String(text || "").trim();
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return (fenced ? fenced[1] : raw).trim();
}

function hydrateRecommendations(rawList, clothes, fallbackOccasion) {
  const byId = new Map(clothes.map((c) => [Number(c.id), c]));
  return (rawList || [])
    .slice(0, 3)
    .map((o, idx) => {
      let items = (o.item_ids || [])
        .map((id) => byId.get(Number(id)))
        .filter(Boolean)
        .map(publicItem);
      if (!items.length && Array.isArray(o.items)) {
        items = o.items
          .map((it) => byId.get(Number(it.id)) || it)
          .filter((it) => it && it.id)
          .map(publicItem);
      }
      if (!items.length) return null;
      const id = `rec_${Date.now()}_${idx}_${items.map((x) => x.id).join("-")}`;
      return {
        id,
        title: o.title || `推荐 ${idx + 1}`,
        summary: o.summary || `${fallbackOccasion || "日常"}搭配`,
        reason: o.reason || "结合衣橱与你的问题生成",
        tip: o.tip || "点击查看单品细节；落地可约附近管家。",
        items,
        actions: [
          { label: "查看衣橱", href: "/pages/image-manage.html" },
          { label: "约附近管家", href: "/pages/share.html" },
        ],
      };
    })
    .filter(Boolean);
}

async function callChatLlm({ message, history, clothes, profile, styleHints }) {
  const apiKey = process.env.AI_API_KEY || process.env.DASHSCOPE_API_KEY || "";
  if (!apiKey) return null;

  const base = (process.env.AI_API_BASE || "https://dashscope.aliyuncs.com/compatible-mode/v1").replace(
    /\/$/,
    ""
  );
  const model = process.env.AI_MODEL || "qwen-plus";
  const enableThinking =
    String(process.env.AI_ENABLE_THINKING || "false").toLowerCase() === "true";

  const wardrobeBrief = clothes.slice(0, 40).map((c) => ({
    id: c.id,
    name: c.name,
    color: c.color,
    season: c.season,
    category: c.category,
  }));

  const system = `你是「衣境」穿搭顾问，用口语简短中文回复用户。
规则：
1. 只能从用户衣橱单品里推荐，禁止虚构衣橱外衣服。
2. 若衣橱为空或不够，如实说明，并建议去添加衣物或预约附近管家上门整理。
3. 结合形象档案（身型/肤色）给理由，要具体。
4. 必须返回严格 JSON（不要 markdown）：
{"reply":"对用户说的话","recommendations":[{"title":"主推","summary":"一句话","reason":"为什么","item_ids":[1,2],"tip":"小提示"}],"quick_replies":["可继续追问的短句"]}
5. recommendations 最多 3 条；item_ids 必须来自衣橱 id；若不需要推卡片可给空数组。
6. quick_replies 最多 4 条短句，方便用户继续点选。`;

  const context = {
    wardrobe: wardrobeBrief,
    profile: profile
      ? {
          height: profile.height,
          weight: profile.weight,
          body_shape: profile.body_shape,
          face_shape: profile.face_shape,
          skin_tone: profile.skin_tone,
        }
      : null,
    style_hints: {
      body_recommend: styleHints?.body?.recommend || [],
      body_avoid: styleHints?.body?.avoid || [],
      skin_colors: styleHints?.skin?.colors || [],
    },
  };

  const messages = [
    { role: "system", content: system },
    {
      role: "user",
      content: `【用户档案与衣橱】\n${JSON.stringify(context)}\n\n请根据后续对话推荐。先确认已收到上下文，之后只按用户问题回答并输出 JSON。`,
    },
    {
      role: "assistant",
      content: JSON.stringify({
        reply: "好的，我已了解你的衣橱和形象档案，可以直接问我怎么穿。",
        recommendations: [],
        quick_replies: QUICK_PROMPTS.slice(0, 3),
      }),
    },
  ];

  const hist = Array.isArray(history) ? history.slice(-8) : [];
  for (const h of hist) {
    const role = h.role === "assistant" ? "assistant" : "user";
    const content = String(h.content || "").trim().slice(0, 800);
    if (!content) continue;
    messages.push({ role, content });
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
      temperature: 0.55,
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

function ruleChatReply({ message, clothes, profile, styleHints }) {
  const occasion = detectOccasion(message);
  const season = detectSeason(message);
  if (!clothes.length) {
    return {
      mode: "empty",
      reply:
        "你的衣橱里还没有衣服。先去「形象管理」加几件，或直接约附近管家上门帮你建档整理，我才能精准推荐。",
      recommendations: [],
      quick_replies: ["去添加衣物", "约附近管家"],
      occasion,
      season,
    };
  }

  const outfits = buildRuleOutfits({ clothes, occasion, season, profile, styleHints });
  const recommendations = hydrateRecommendations(
    outfits.map((o) => ({
      title: o.title,
      summary: o.summary,
      reason: o.reason,
      tip: o.tip,
      items: o.items,
      item_ids: o.items.map((i) => i.id),
    })),
    clothes,
    occasion
  );

  const names = (recommendations[0]?.items || []).map((i) => i.name).slice(0, 3).join("、");
  return {
    mode: process.env.AI_API_KEY || process.env.DASHSCOPE_API_KEY ? "rule_fallback" : "rule",
    reply: names
      ? `按「${occasion}」帮你从衣橱里挑了方案，主推用到：${names}。点下面卡片可查看详情；要上门试穿整理再约管家。`
      : `我按「${occasion}」看了你的衣橱，单品还不够凑成完整搭配。可以再加几件，或约附近管家上门整理。`,
    recommendations,
    quick_replies: ["换一套更正式的", "再来休闲一点的", "约附近管家"],
    occasion,
    season,
  };
}

async function chatOutfit(input) {
  const clothes = normalizeClothes(input.clothes || []);
  const message = String(input.message || "").trim();
  const history = input.history || [];
  const profile = input.profile || null;
  const styleHints = input.styleHints || null;

  if (!message) {
    return {
      mode: "idle",
      reply: "想穿什么场合？直接问我，例如「明天面试穿什么」。",
      recommendations: [],
      quick_replies: QUICK_PROMPTS,
    };
  }

  // 快捷意图：跳转类
  if (/约附近管家|预约管家|找管家/.test(message)) {
    return {
      mode: "nav",
      reply: "好，去匹配附近管家吧。上门整理、试穿把关比纯线上建议更准。",
      recommendations: [],
      quick_replies: QUICK_PROMPTS.slice(0, 3),
      navigate: "/pages/share.html",
    };
  }
  if (/去添加衣物|添加衣服|打开衣橱/.test(message)) {
    return {
      mode: "nav",
      reply: "去形象管理把衣服加进衣橱后，再回来问我，推荐会更准。",
      recommendations: [],
      quick_replies: QUICK_PROMPTS.slice(0, 3),
      navigate: "/pages/image-manage.html",
    };
  }

  let mode = "rule";
  let parsed = null;
  let aiError = null;

  try {
    parsed = await callChatLlm({ message, history, clothes, profile, styleHints });
    if (parsed?.reply) mode = "ai";
  } catch (e) {
    aiError = e.message || String(e);
    console.warn("[ai-outfit] chat fallback:", aiError);
  }

  if (parsed?.reply) {
    const occasion = detectOccasion(message);
    const recommendations = hydrateRecommendations(parsed.recommendations, clothes, occasion);
    // 衣橱空却硬推 → 纠正
    if (!clothes.length) {
      return {
        mode: "empty",
        reply:
          parsed.reply ||
          "衣橱还是空的，先添加衣物或约管家上门建档，我才能给你可点击的精准方案。",
        recommendations: [],
        quick_replies: ["去添加衣物", "约附近管家"],
        ai_error: aiError,
      };
    }
    return {
      mode,
      reply: String(parsed.reply).slice(0, 800),
      recommendations,
      quick_replies: Array.isArray(parsed.quick_replies)
        ? parsed.quick_replies.map(String).slice(0, 4)
        : QUICK_PROMPTS.slice(0, 3),
      ai_error: aiError,
    };
  }

  const fallback = ruleChatReply({ message, clothes, profile, styleHints });
  fallback.ai_error = aiError;
  return fallback;
}

/** 兼容旧版一键生成 */
async function generateOutfitPlan(input) {
  const clothes = normalizeClothes(input.clothes || []);
  const occasion = String(input.occasion || "通勤").trim() || "通勤";
  const season = String(input.season || "不限").trim();
  const note = String(input.note || "").trim();
  const message = [occasion, season !== "不限" ? season : "", note, "帮我搭配"].filter(Boolean).join("，");
  const chat = await chatOutfit({
    message,
    clothes: input.clothes,
    profile: input.profile,
    styleHints: input.styleHints,
    history: [],
  });
  return {
    mode: chat.mode,
    occasion,
    season,
    note,
    wardrobe_count: clothes.length,
    outfits: (chat.recommendations || []).map((r) => ({
      title: r.title,
      summary: r.summary,
      reason: r.reason,
      tip: r.tip,
      items: r.items,
    })),
    butler_hint: "AI 给思路；合身与现场整理可约附近管家。",
    ai_error: chat.ai_error,
  };
}

module.exports = {
  OCCASIONS,
  QUICK_PROMPTS,
  generateOutfitPlan,
  chatOutfit,
};
