/**
 * 弹出支付宝收款（适配网上生成的完整收款海报）
 * showAlipayPay({ amount, reason }).then(paid => boolean)
 */
function showAlipayPay(opts = {}) {
  const amount = Number(opts.amount || 0);
  const reason = String(opts.reason || "订单支付");
  const cfg =
    typeof getAlipayPayConfig === "function"
      ? getAlipayPayConfig()
      : { qrUrl: "/assets/alipay-qr.png", title: "支付宝收款", tip: "" };

  return new Promise((resolve) => {
    const old = document.getElementById("alipay-pay-mask");
    if (old) old.remove();

    const mask = document.createElement("div");
    mask.id = "alipay-pay-mask";
    mask.innerHTML = `
      <div class="alipay-pay-sheet" role="dialog" aria-modal="true">
        <button type="button" class="alipay-pay-x" data-act="cancel" aria-label="关闭">×</button>

        <div class="alipay-pay-meta">
          <div class="alipay-pay-brand">
            <span class="alipay-pay-logo">支</span>
            <span>支付宝收款</span>
          </div>
          <div class="alipay-pay-amount">¥${amount.toFixed(2)}</div>
          <div class="alipay-pay-reason">${escapePayText(reason)}</div>
        </div>

        <div class="alipay-pay-poster">
          <img class="alipay-pay-qr" src="${cfg.qrUrl}?t=${Date.now()}" alt="支付宝收款码" />
          <p class="alipay-pay-missing" hidden>
            还没有收款码图片。<br/>请把网上生成的支付宝收款海报放到<br/><code>assets/alipay-qr.png</code>
          </p>
        </div>

        <p class="alipay-pay-tip">请用支付宝扫上方收款码，付完后点「我已支付」</p>

        <div class="alipay-pay-actions">
          <button type="button" class="alipay-pay-ok" data-act="paid">我已支付</button>
          <button type="button" class="alipay-pay-cancel" data-act="cancel">取消</button>
        </div>
      </div>
    `;
    document.body.appendChild(mask);

    const img = mask.querySelector(".alipay-pay-qr");
    const missing = mask.querySelector(".alipay-pay-missing");
    img.addEventListener("error", () => {
      img.classList.add("is-missing");
      missing.hidden = false;
    });
    img.addEventListener("load", () => {
      img.classList.remove("is-missing");
      missing.hidden = true;
    });

    const done = (paid) => {
      mask.remove();
      resolve(paid);
    };
    mask.addEventListener("click", (e) => {
      if (e.target === mask) done(false);
      const act = e.target.closest("[data-act]")?.dataset.act;
      if (act === "paid") done(true);
      if (act === "cancel") done(false);
    });
  });
}

function escapePayText(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
