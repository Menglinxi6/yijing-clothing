// 支付宝真实收款码配置
// 请把你支付宝 App「收钱」里保存的收款码图片，放到：
//   assets/alipay-qr.png
// 或改成你的图片路径 / 文件名。
const ALIPAY_PAY_DEFAULTS = {
  qrUrl: "/assets/alipay-qr.png",
  title: "支付宝收款",
  tip: "请使用支付宝扫一扫付款，付款完成后点「我已支付」",
};

function getAlipayPayConfig() {
  return {
    qrUrl: localStorage.getItem("ALIPAY_QR_URL") || ALIPAY_PAY_DEFAULTS.qrUrl,
    title: ALIPAY_PAY_DEFAULTS.title,
    tip: ALIPAY_PAY_DEFAULTS.tip,
  };
}

function setAlipayQrUrl(url) {
  if (url != null) localStorage.setItem("ALIPAY_QR_URL", String(url).trim());
}
