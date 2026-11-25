// 高德地图配置（收货选点 / 定位解析）
// 已写入你控制台「衣境服装」应用的 Key，打开页面即可用，不用再手动填。
const AMAP_DEFAULTS = {
  // Web端(JS API) → mlx
  jsKey: "be98206f3d76947dc6b37b836e01e73c",
  // Web服务 → mlx77
  webKey: "43088168a61b9414266a10324dbdf95e",
  // JS API 安全密钥
  security: "ff48477e622d076dc2060f51d4de9825",
};

function getAmapConfig() {
  return {
    key:
      localStorage.getItem("AMAP_JS_KEY") ||
      localStorage.getItem("AMAP_KEY") ||
      AMAP_DEFAULTS.jsKey,
    webKey:
      localStorage.getItem("AMAP_WEB_KEY") ||
      localStorage.getItem("AMAP_KEY") ||
      AMAP_DEFAULTS.webKey,
    security: localStorage.getItem("AMAP_SECURITY") || AMAP_DEFAULTS.security,
  };
}

function setAmapConfig({ jsKey, webKey, security } = {}) {
  if (jsKey != null) {
    localStorage.setItem("AMAP_JS_KEY", String(jsKey).trim());
    localStorage.setItem("AMAP_KEY", String(jsKey).trim());
  }
  if (webKey != null) localStorage.setItem("AMAP_WEB_KEY", String(webKey).trim());
  if (security != null) localStorage.setItem("AMAP_SECURITY", String(security).trim());
}

function hasAmapKey() {
  const cfg = getAmapConfig();
  return Boolean(cfg.key || cfg.webKey);
}
