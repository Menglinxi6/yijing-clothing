/**
 * 支付宝电脑/手机网站支付（优先沙箱）
 * 环境变量见 .env.example
 */
const crypto = require("crypto");

function env(key, fallback = "") {
  const v = process.env[key];
  return v == null || v === "" ? fallback : String(v).trim();
}

function isAlipayConfigured() {
  return Boolean(
    env("ALIPAY_APP_ID") && env("ALIPAY_PRIVATE_KEY") && env("ALIPAY_PUBLIC_KEY")
  );
}

function isSandbox() {
  const flag = env("ALIPAY_SANDBOX", "true").toLowerCase();
  return flag === "1" || flag === "true" || flag === "yes";
}

function gateway() {
  return (
    env("ALIPAY_GATEWAY") ||
    (isSandbox()
      ? "https://openapi-sandbox.dl.alipaydev.com/gateway.do"
      : "https://openapi.alipay.com/gateway.do")
  );
}

function normalizeKey(raw, type) {
  let key = String(raw || "")
    .replace(/\\n/g, "\n")
    .replace(/\r/g, "")
    .trim();
  if (!key) return "";
  if (key.includes("BEGIN")) return key;
  const body = key.replace(/\s+/g, "");
  const lines = body.match(/.{1,64}/g).join("\n");
  if (type === "private") {
    // 沙箱常见 PKCS8；若报错可改成 RSA PRIVATE KEY
    return `-----BEGIN PRIVATE KEY-----\n${lines}\n-----END PRIVATE KEY-----`;
  }
  return `-----BEGIN PUBLIC KEY-----\n${lines}\n-----END PUBLIC KEY-----`;
}

function buildSignContent(params) {
  return Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== "" && k !== "sign")
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join("&");
}

function signParams(params) {
  const content = buildSignContent(params);
  const key = normalizeKey(env("ALIPAY_PRIVATE_KEY"), "private");
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(content, "utf8");
  signer.end();
  return signer.sign(key, "base64");
}

function verifyParams(params) {
  const sign = params.sign;
  if (!sign) return false;
  const copy = { ...params };
  delete copy.sign;
  delete copy.sign_type;
  const content = buildSignContent(copy);
  const key = normalizeKey(env("ALIPAY_PUBLIC_KEY"), "public");
  const verifier = crypto.createVerify("RSA-SHA256");
  verifier.update(content, "utf8");
  verifier.end();
  try {
    return verifier.verify(key, sign, "base64");
  } catch (_) {
    return false;
  }
}

function publicBase() {
  return env("PUBLIC_BASE_URL", "https://yijing.bond").replace(/\/$/, "");
}

function makeOutTradeNo(prefix = "W") {
  const t = Date.now().toString();
  const r = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `${prefix}${t}${r}`.slice(0, 64);
}

/**
 * 生成手机网站支付跳转表单（alipay.trade.wap.pay）
 */
function buildWapPayHtml({ outTradeNo, amount, subject, returnPath = "/pages/image-manage.html" }) {
  if (!isAlipayConfigured()) {
    throw new Error("支付宝未配置：请填写 ALIPAY_APP_ID / ALIPAY_PRIVATE_KEY / ALIPAY_PUBLIC_KEY");
  }
  const biz = {
    out_trade_no: outTradeNo,
    product_code: "QUICK_WAP_WAY",
    total_amount: Number(amount).toFixed(2),
    subject: String(subject || "衣境支付").slice(0, 256),
  };
  const notifyUrl = env("ALIPAY_NOTIFY_URL") || `${publicBase()}/api/alipay/notify`;
  const returnUrl =
    env("ALIPAY_RETURN_URL") ||
    `${publicBase()}${returnPath}${returnPath.includes("?") ? "&" : "?"}out_trade_no=${encodeURIComponent(
      outTradeNo
    )}`;

  const params = {
    app_id: env("ALIPAY_APP_ID"),
    method: "alipay.trade.wap.pay",
    format: "JSON",
    charset: "utf-8",
    sign_type: "RSA2",
    timestamp: new Date().toISOString().replace("T", " ").slice(0, 19),
    version: "1.0",
    notify_url: notifyUrl,
    return_url: returnUrl,
    biz_content: JSON.stringify(biz),
  };
  params.sign = signParams(params);

  const inputs = Object.keys(params)
    .map(
      (k) =>
        `<input type="hidden" name="${k}" value="${String(params[k])
          .replace(/&/g, "&amp;")
          .replace(/"/g, "&quot;")
          .replace(/</g, "&lt;")}" />`
    )
    .join("\n");

  return `<!DOCTYPE html><html><head><meta charset="utf-8"/><title>跳转支付宝</title></head>
<body>
<form id="alipaysubmit" name="alipaysubmit" action="${gateway()}?charset=utf-8" method="POST">
${inputs}
</form>
<script>document.forms['alipaysubmit'].submit();</script>
</body></html>`;
}

module.exports = {
  isAlipayConfigured,
  isSandbox,
  gateway,
  verifyParams,
  makeOutTradeNo,
  buildWapPayHtml,
  publicBase,
};
