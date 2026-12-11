/**
 * 一键执行全部迁移（可重复运行，已存在的字段/表会自动跳过）
 */
const { spawnSync } = require("child_process");
const path = require("path");

const scripts = [
  "migrate-profile.js",
  "migrate-extra.js",
  "migrate-pay.js",
  "migrate-order-contact.js",
  "migrate-read.js",
  "migrate-review.js",
  "migrate-consult.js",
  "migrate-admin.js",
  "set-admin-phone.js",
  "migrate-rbac.js",
  "migrate-comments.js",
  "migrate-conv-hide.js",
  "migrate-platform-fees.js",
  "migrate-chat-media.js",
  "migrate-addresses.js",
  "migrate-wardrobe-unlock.js",
  "migrate-alipay-orders.js",
  "migrate-clothes-categories.js",
  "migrate-post-location.js",
  "migrate-service-radius.js",
  "migrate-post-interact.js",
  "migrate-post-type.js",
  "migrate-post-text.js",
  "migrate-ai-chat.js",
  "migrate-feedback.js",
  "migrate-merchant-showcase.js",
  "migrate-clear-feed-posts.js",
  "migrate-clean-fake-merchants.js",
  "migrate-remove-users.js",
  "migrate-real-avatar.js",
];

let failed = 0;
for (const name of scripts) {
  const file = path.join(__dirname, name);
  console.log(`\n>>> ${name}`);
  const r = spawnSync(process.execPath, [file], {
    cwd: __dirname,
    stdio: "inherit",
    env: process.env,
  });
  if (r.status !== 0) {
    failed += 1;
    console.error(`!!! ${name} failed (exit ${r.status})`);
  }
}

if (failed) {
  console.error(`\n完成，但有 ${failed} 个迁移失败`);
  process.exit(1);
}
console.log("\n全部迁移完成");
