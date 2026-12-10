/**
 * 支付宝沙箱（手机网站支付 WAP）
 * 环境变量：
 *   ALIPAY_APP_ID
 *   ALIPAY_PRIVATE_KEY   应用私钥（RSA2）
 *   ALIPAY_PUBLIC_KEY    支付宝公钥（不是应用公钥）
 *   ALIPAY_GATEWAY       默认沙箱网关
 *   ALIPAY_NOTIFY_URL    异步通知，须公网可访问
 *   ALIPAY_RETURN_URL    支付完成回跳
 */
const crypto = require("crypto");

function env(name, fallback = "") {
  const v = process.env[name];
  return v == null || v === "" ? fallback : String(v);
}

function normalizePem(raw, type) {
  let key = String(raw || "").trim().replace(/\\n/g, "\n");
  if (!key) return "";
  if (key.includes("BEGIN")) return key;
  const lines = key.replace(/\s+/g, "").match(/.{1,64}/g) || [];
  if (type === "private") {
    return `-----BEGIN RSA PRIVATE KEY-----\n${lines.join("\n")}\n-----END RSA PRIVATE KEY-----`;
  }
  return `-----BEGIN PUBLIC KEY-----\n${lines.join("\n")}\n-----END PUBLIC KEY-----`;
}

function isAlipayConfigured() {
  return Boolean(
    env("ALIPAY_APP_ID") && env("ALIPAY_PRIVATE_KEY") && env("ALIPAY_PUBLIC_KEY")
  );
}

function getGateway() {
  return env(
    "ALIPAY_GATEWAY",
    "https://openapi-sandbox.dl.alipaydev.com/gateway.do"
  );
}

function getNotifyUrl(req) {
  const fixed = env("ALIPAY_NOTIFY_URL");
  if (fixed) return fixed;
  if (!req) return "";
  const proto = String(req.headers["x-forwarded-proto"] || req.protocol || "https").split(",")[0];
  const host = req.headers["x-forwarded-host"] || req.headers.host;
  return `${proto}://${host}/api/pay/alipay/notify`;
}

function getReturnUrl(req, outTradeNo) {
  const fixed = env("ALIPAY_RETURN_URL");
  const base =
    fixed ||
    (() => {
      if (!req) return "";
      const proto = String(req.headers["x-forwarded-proto"] || req.protocol || "https").split(",")[0];
      const host = req.headers["x-forwarded-host"] || req.headers.host;
      return `${proto}://${host}/pages/alipay-return.html`;
    })();
  const u = new URL(base, "https://yijing.bond");
  if (outTradeNo) u.searchParams.set("out_trade_no", outTradeNo);
  return u.toString();
}

function signParams(params) {
  const privateKey = normalizePem(env("ALIPAY_PRIVATE_KEY"), "private");
  const sorted = Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== "" && k !== "sign")
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join("&");
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(sorted, "utf8");
  signer.end();
  return signer.sign(privateKey, "base64");
}

function verifyNotify(params) {
  const sign = params.sign;
  const signType = params.sign_type || "RSA2";
  if (!sign || signType !== "RSA2") return false;
  const publicKey = normalizePem(env("ALIPAY_PUBLIC_KEY"), "public");
  const sorted = Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== "" && k !== "sign" && k !== "sign_type")
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join("&");
  const verifier = crypto.createVerify("RSA-SHA256");
  verifier.update(sorted, "utf8");
  verifier.end();
  return verifier.verify(publicKey, sign, "base64");
}

function buildWapPayHtml({ outTradeNo, amount, subject, notifyUrl, returnUrl }) {
  if (!isAlipayConfigured()) {
    throw new Error("未配置支付宝沙箱（ALIPAY_APP_ID / PRIVATE_KEY / PUBLIC_KEY）");
  }
  const total = Number(amount).toFixed(2);
  const bizContent = JSON.stringify({
    out_trade_no: outTradeNo,
    product_code: "QUICK_WAP_WAY",
    total_amount: total,
    subject: String(subject || "衣境支付").slice(0, 128),
  });
  const params = {
    app_id: env("ALIPAY_APP_ID"),
    method: "alipay.trade.wap.pay",
    format: "JSON",
    charset: "utf-8",
    sign_type: "RSA2",
    timestamp: new Date()
      .toISOString()
      .replace("T", " ")
      .replace(/\.\d+Z$/, "")
      .replace(/-/g, "-"),
    version: "1.0",
    notify_url: notifyUrl,
    return_url: returnUrl,
    biz_content: bizContent,
  };
  // 支付宝要求 timestamp: yyyy-MM-dd HH:mm:ss（本地时区）
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  params.timestamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(
    now.getHours()
  )}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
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

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head><meta charset="UTF-8" /><title>跳转支付宝沙箱</title></head>
<body>
  <p style="font-family:sans-serif;text-align:center;margin-top:40px">正在跳转支付宝沙箱收银台…</p>
  <form id="alipay" action="${getGateway()}" method="POST">${inputs}</form>
  <script>document.getElementById("alipay").submit();</script>
</body>
</html>`;
}

module.exports = {
  isAlipayConfigured,
  getGateway,
  getNotifyUrl,
  getReturnUrl,
  buildWapPayHtml,
  verifyNotify,
};
