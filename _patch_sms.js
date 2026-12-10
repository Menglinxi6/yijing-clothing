const fs = require("fs");
const p = "server/index.js";
let s = fs.readFileSync(p, "utf8");
function rep(a, b) {
  if (!s.includes(a)) throw new Error("NOT FOUND: " + a.slice(0, 80));
  s = s.replace(a, b);
}
rep(
  'const { isSmsConfigured, sendLoginCode } = require("./sms-aliyun");',
  'const { isSmsConfigured, sendLoginCode } = require("./sms-aliyun");\nconst { isSpugConfigured, sendLoginCode: sendViaSpug } = require("./sms-spug");'
);
rep(
  `    const code = createSmsCode();
    const realSms = isSmsConfigured();

    if (realSms) {
      try {
        await sendLoginCode(phone, code);
      } catch (smsErr) {
        console.error("[SMS] aliyun send fail", smsErr.code || "", smsErr.message, smsErr.requestId || "");
        return fail(res, smsErr.message || "短信发送失败，请稍后重试");
      }
      saveSmsCode(phone, scene, code);
      console.log(\`[SMS] \${scene} \${phone} sent via Aliyun\`);
      ok(res, { expire_in: Math.floor(SMS_TTL_MS / 1000), via: "aliyun" }, "验证码已发送到手机");
      return;
    }`,
  `    const code = createSmsCode();
    const useSpug = isSpugConfigured();
    const realSms = useSpug || isSmsConfigured();

    if (realSms) {
      try {
        if (useSpug) await sendViaSpug(phone, code);
        else await sendLoginCode(phone, code);
      } catch (smsErr) {
        console.error("[SMS] send fail", smsErr.code || "", smsErr.message, smsErr.requestId || "");
        return fail(res, smsErr.message || "短信发送失败，请稍后重试");
      }
      saveSmsCode(phone, scene, code);
      console.log(\`[SMS] \${scene} \${phone} sent via \${useSpug ? "Spug" : "Aliyun"}\`);
      ok(res, { expire_in: Math.floor(SMS_TTL_MS / 1000), via: useSpug ? "spug" : "aliyun" }, "验证码已发送到手机");
      return;
    }`
);
fs.writeFileSync(p, s);
console.log("SMS_WIRED");
