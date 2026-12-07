/**
 * AI 搭配：优先调大模型；无 Key / 失败时用衣橱+形象档案规则兜底。
 * 环境变量（可选）：
 *   AI_API_KEY / AI_API_BASE / AI_MODEL
 * 默认兼容通义千问 OpenAI 协议。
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
    const hit = preferColors.some((c) => item.color && item.color.includes(c.replace(/色$/, "")));
    if (hit) score += 2;
  }
  if (profile?.body_shape && /梨形|H型/.test(profile.body_shape) && /外套|直筒|A字/.test(text)) score += 1;
  return score;
}

function buildRuleOutfits({ clothes, occasion, season, profile, styleHints }) {
  const preferColors = [
    ...((styleHints?.skin?.colors || []).slice(0, 6) || []),
  ].map(String);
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
    if (/通勤|面试|正式|换季|约会|聚会/.test(occasion || "")) {
      const outer = pickOne(byRole.outer, used);
      if (outer) items.push(outer);
    } else if (i === 0) {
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
      const leftovers = pool.filter((c) => !used.has(c.id)).slice(0, 3);
      leftovers.forEach((c) => {
        used.add(c.id);
        items.push(c);
      });
    }
    if (!items.length) break;
    items.forEach((it) => usedGlobal.add(it.id));

    const colors = [...new Set(items.map((x) => x.color).filter(Boolean))];
    const bodyTip = styleHints?.body?.tip || "";
    const avoid = (styleHints?.body?.avoid || []).slice(0, 3).join("、");
    outfits.push({
      title: titles[i] || `方案 ${i + 1}`,
      summary: `${occasion || "日常"}场景：以衣橱现有单品组合，突出${colors.slice(0, 2).join("、") || "基础色"}。`,
      reason: [
        profile?.body_shape ? `结合你的身型（${profile.body_shape}）做层次与比例` : "按场合优先选干净利落的基础款",
        preferColors.length ? `参考肤色建议色系：${preferColors.slice(0, 3).join("、")}` : null,
        avoid ? `尽量避开：${avoid}` : null,
        bodyTip || null,
      ]
        .filter(Boolean)
        .join("；"),
      items: items.map(({ id, name, color, season: s, category, image, role }) => ({
        id,
        name,
        color,
        season: s,
        category,
        image,
        role,
      })),
      tip:
        OCCASIONS.find((o) => o.key === occasion)?.tip ||
        "先试穿看合身与褶皱，不满意可约管家上门整理试穿。",
    });
  }

  return outfits;
}

function stripJsonFence(text) {
  const raw = String(text || "").trim();
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return (fenced ? fenced[1] : raw).trim();
}

async function callLlmOutfit({ clothes, occasion, season, note, profile, styleHints }) {
  const apiKey = process.env.AI_API_KEY || process.env.DASHSCOPE_API_KEY || "";
  if (!apiKey) return null;

  const base = (process.env.AI_API_BASE || "https://dashscope.aliyuncs.com/compatible-mode/v1").replace(
    /\/$/,
    ""
  );
  const model = process.env.AI_MODEL || "qwen-plus";

  const wardrobeBrief = clothes.slice(0, 40).map((c) => ({
    id: c.id,
    name: c.name,
    color: c.color,
    season: c.season,
    category: c.category,
  }));

  const system = `你是衣境平台的穿搭顾问。只能从用户衣橱里的单品里选搭配，不要虚构衣橱外的衣服。
返回严格 JSON（不要 markdown）：
{"outfits":[{"title":"主推搭配","summary":"一句话","reason":"为什么这样搭","item_ids":[1,2],"tip":"试穿/场合小提示"}]}
最多 3 套；item_ids 必须来自给定衣橱 id。`;

  const userMsg = {
    occasion: occasion || "日常",
    season: season || "不限",
    note: note || "",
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
    wardrobe: wardrobeBrief,
  };

  // qwen4-max 等默认开思考；穿搭 JSON 任务关掉更稳、更快、更省
  const enableThinking =
    String(process.env.AI_ENABLE_THINKING || "false").toLowerCase() === "true";

  const resp = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      temperature: 0.6,
      enable_thinking: enableThinking,
      messages: [
        { role: "system", content: system },
        { role: "user", content: JSON.stringify(userMsg) },
      ],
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
  const parsed = JSON.parse(stripJsonFence(content));
  const byId = new Map(clothes.map((c) => [Number(c.id), c]));

  const outfits = (parsed.outfits || [])
    .slice(0, 3)
    .map((o, idx) => {
      const items = (o.item_ids || [])
        .map((id) => byId.get(Number(id)))
        .filter(Boolean)
        .map(({ id, name, color, season: s, category, image, role }) => ({
          id,
          name,
          color,
          season: s,
          category,
          image,
          role,
        }));
      if (!items.length) return null;
      return {
        title: o.title || `方案 ${idx + 1}`,
        summary: o.summary || `${occasion || "日常"}搭配建议`,
        reason: o.reason || "结合衣橱与场合生成",
        items,
        tip: o.tip || "现场试穿更准；需要可预约附近管家上门。",
      };
    })
    .filter(Boolean);

  return outfits.length ? outfits : null;
}

async function generateOutfitPlan(input) {
  const clothes = normalizeClothes(input.clothes || []);
  const occasion = String(input.occasion || "通勤").trim() || "通勤";
  const season = String(input.season || "不限").trim();
  const note = String(input.note || "").trim();
  const profile = input.profile || null;
  const styleHints = input.styleHints || null;

  if (!clothes.length) {
    return {
      mode: "empty",
      occasion,
      season,
      outfits: [],
      butler_hint: "衣橱还是空的。可先添加几件衣服，或直接预约附近管家上门帮你建档整理。",
    };
  }

  let mode = "rule";
  let outfits = null;
  let aiError = null;

  try {
    outfits = await callLlmOutfit({ clothes, occasion, season, note, profile, styleHints });
    if (outfits?.length) mode = "ai";
  } catch (e) {
    aiError = e.message || String(e);
    console.warn("[ai-outfit] LLM fallback:", aiError);
  }

  if (!outfits?.length) {
    outfits = buildRuleOutfits({ clothes, occasion, season, profile, styleHints });
    mode = process.env.AI_API_KEY || process.env.DASHSCOPE_API_KEY ? "rule_fallback" : "rule";
  }

  return {
    mode,
    occasion,
    season,
    note,
    wardrobe_count: clothes.length,
    outfits,
    butler_hint:
      "AI 给的是思路与组合；合身、熨烫、现场取舍更适合约附近管家上门完成。",
    ai_error: aiError,
  };
}

module.exports = {
  OCCASIONS,
  generateOutfitPlan,
};
