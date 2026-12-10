/**
 * Spug 推送助手 · 短信验证码发送
 * 我们自己生成验证码、自己校验、自己管过期与频率；
 * 这里只负责把「手机号 + 验证码」交给 Spug 真发短信。
 *
 * 环境变量：
 *   SPUG_SMS_URL   例：https://push.spug.cc/sms/xxxx（Spug 短信项目地址）
 * 未配置时 isSpugConfigured()=false，回落到阿里云或演示模式。
 */

function env(name, fallback = "") {
  return String(process.env[name] || fallback).trim();
}

function isSpugConfigured() {
  return Boolean(env("SPUG_SMS_URL"));
}

async function sendSpugCode(phone, code) {
  const url = env("SPUG_SMS_URL");
  if (!url) {
    const err = new Error("Spug 短信未配置");
    err.code = "SPUG_NOT_CONFIGURED";
    throw err;
  }

  const resp = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ to: String(phone), code: String(code) }),
  });

  const text = await resp.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch (_) {
    data = null;
  }

  if (!resp.ok || !data || Number(data.code) !== 200) {
    const msg = data?.msg || `短信发送失败（${resp.status}）`;
    const err = new Error(msg);
    err.code = data?.code || "SPUG_SEND_FAIL";
    err.requestId = data?.request_id;
    throw err;
  }
  return data;
}

module.exports = {
  isSpugConfigured,
  sendSpugCode,
  // 向后兼容：server/index.js 以 sendLoginCode 解构，与阿里云模块保持同名
  sendLoginCode: sendSpugCode,
};
