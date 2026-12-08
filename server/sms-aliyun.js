/**
 * 阿里云短信验证码（dysmsapi）
 * 需在控制台开通短信服务，并审核签名 + 验证码模板（模板变量一般为 code）
 *
 * 环境变量：
 *   SMS_ACCESS_KEY_ID / SMS_ACCESS_KEY_SECRET
 *   SMS_SIGN_NAME / SMS_TEMPLATE_CODE
 * 未配齐时 isSmsConfigured()=false，走演示模式回显验证码。
 */
const Core = require("@alicloud/pop-core");

function env(name, fallback = "") {
  return String(process.env[name] || fallback).trim();
}

function isSmsConfigured() {
  return Boolean(
    env("SMS_ACCESS_KEY_ID") &&
      env("SMS_ACCESS_KEY_SECRET") &&
      env("SMS_SIGN_NAME") &&
      env("SMS_TEMPLATE_CODE")
  );
}

async function sendLoginCode(phone, code) {
  if (!isSmsConfigured()) {
    const err = new Error("短信未配置");
    err.code = "SMS_NOT_CONFIGURED";
    throw err;
  }

  const client = new Core({
    accessKeyId: env("SMS_ACCESS_KEY_ID"),
    accessKeySecret: env("SMS_ACCESS_KEY_SECRET"),
    endpoint: env("SMS_ENDPOINT", "https://dysmsapi.aliyuncs.com"),
    apiVersion: "2017-05-25",
  });

  const templateParamKey = env("SMS_TEMPLATE_PARAM", "code") || "code";
  const params = {
    PhoneNumbers: String(phone),
    SignName: env("SMS_SIGN_NAME"),
    TemplateCode: env("SMS_TEMPLATE_CODE"),
    TemplateParam: JSON.stringify({ [templateParamKey]: String(code) }),
  };

  const result = await client.request("SendSms", params, {
    method: "POST",
    formatParams: false,
  });

  if (!result || result.Code !== "OK") {
    const msg = result?.Message || result?.Code || "短信发送失败";
    const err = new Error(msg);
    err.code = result?.Code || "SMS_SEND_FAIL";
    err.requestId = result?.RequestId;
    throw err;
  }
  return result;
}

module.exports = {
  isSmsConfigured,
  sendLoginCode,
};
