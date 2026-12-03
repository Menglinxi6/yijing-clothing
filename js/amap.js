// 定位 + 逆地理（国内优先走高德 Web 服务 Key）
const AMAP_KEY = localStorage.getItem("AMAP_KEY") || "";

const LOCATE_CACHE_KEY = "yijing_last_locate";
const LOCATE_CACHE_MS = 60 * 1000;

function readLocateCache() {
  try {
    const raw = localStorage.getItem(LOCATE_CACHE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || !data.ts) return null;
    if (Date.now() - data.ts > LOCATE_CACHE_MS) return null;
    if (!Number.isFinite(data.lng) || !Number.isFinite(data.lat)) return null;
    if (!data.address) return null;
    return data;
  } catch (_) {
    return null;
  }
}

function writeLocateCache(data) {
  try {
    localStorage.setItem(
      LOCATE_CACHE_KEY,
      JSON.stringify({ ...data, ts: Date.now() })
    );
  } catch (_) {}
}

function clearLocateCache() {
  try {
    localStorage.removeItem(LOCATE_CACHE_KEY);
  } catch (_) {}
}

// WGS84 -> GCJ-02（高德坐标系），避免逆地理偏到别的城市
function wgs84ToGcj02(lng, lat) {
  const PI = Math.PI;
  const a = 6378245.0;
  const ee = 0.00669342162296594323;

  function outOfChina(lon, la) {
    return lon < 72.004 || lon > 137.8347 || la < 0.8293 || la > 55.8271;
  }
  function transformLat(x, y) {
    let ret =
      -100.0 +
      2.0 * x +
      3.0 * y +
      0.2 * y * y +
      0.1 * x * y +
      0.2 * Math.sqrt(Math.abs(x));
    ret +=
      ((20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0) / 3.0;
    ret +=
      ((20.0 * Math.sin(y * PI) + 40.0 * Math.sin((y / 3.0) * PI)) * 2.0) / 3.0;
    ret +=
      ((160.0 * Math.sin((y / 12.0) * PI) + 320 * Math.sin((y * PI) / 30.0)) * 2.0) /
      3.0;
    return ret;
  }
  function transformLng(x, y) {
    let ret =
      300.0 +
      x +
      2.0 * y +
      0.1 * x * x +
      0.1 * x * y +
      0.1 * Math.sqrt(Math.abs(x));
    ret +=
      ((20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0) / 3.0;
    ret +=
      ((20.0 * Math.sin(x * PI) + 40.0 * Math.sin((x / 3.0) * PI)) * 2.0) / 3.0;
    ret +=
      ((150.0 * Math.sin((x / 12.0) * PI) + 300.0 * Math.sin((x / 30.0) * PI)) *
        2.0) /
      3.0;
    return ret;
  }

  if (outOfChina(lng, lat)) return { lng, lat };
  let dLat = transformLat(lng - 105.0, lat - 35.0);
  let dLng = transformLng(lng - 105.0, lat - 35.0);
  const radLat = (lat / 180.0) * PI;
  let magic = Math.sin(radLat);
  magic = 1 - ee * magic * magic;
  const sqrtMagic = Math.sqrt(magic);
  dLat = (dLat * 180.0) / (((a * (1 - ee)) / (magic * sqrtMagic)) * PI);
  dLng = (dLng * 180.0) / ((a / sqrtMagic) * Math.cos(radLat) * PI);
  return {
    lng: Number((lng + dLng).toFixed(6)),
    lat: Number((lat + dLat).toFixed(6)),
  };
}

/** 单次 geolocation 请求 */
function requestGeoPosition(options) {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("当前浏览器不支持定位"));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, reject, options);
  });
}

/** 浏览器原始定位，始终返回 WGS84；高精度失败会自动降级 */
async function getCurrentPosition() {
  if (!navigator.geolocation) {
    throw new Error("当前浏览器不支持定位，请手动选点");
  }

  const tryOnce = async (opts) => {
    const pos = await requestGeoPosition(opts);
    return {
      lng: Number(pos.coords.longitude.toFixed(6)),
      lat: Number(pos.coords.latitude.toFixed(6)),
      accuracy: Number(pos.coords.accuracy || 99999),
      fromCache: false,
    };
  };

  try {
    return await tryOnce({
      enableHighAccuracy: true,
      timeout: 10000,
      maximumAge: 60000,
    });
  } catch (_) {
    // 电脑/权限受限时，改用低精度再试一次
    try {
      return await tryOnce({
        enableHighAccuracy: false,
        timeout: 12000,
        maximumAge: 5 * 60 * 1000,
      });
    } catch (err) {
      let msg = "定位失败，请检查定位权限";
      if (err && err.code === 1) msg = "定位被拒绝";
      if (err && err.code === 2) msg = "暂时获取不到位置";
      if (err && err.code === 3) msg = "定位超时";
      const e = new Error(msg);
      e.code = err?.code;
      throw e;
    }
  }
}

/** 浏览器 GPS 不可用时：走服务端高德 IP 粗定位 */
async function locateByIpFallback() {
  const cfg =
    typeof getAmapConfig === "function"
      ? getAmapConfig()
      : { webKey: AMAP_KEY, key: AMAP_KEY };
  const webKey = cfg.webKey || cfg.key || AMAP_KEY || "";
  const qs = new URLSearchParams();
  if (webKey) qs.set("key", webKey);
  const res = await fetch(`/api/geocode/ip?${qs.toString()}`, {
    headers: webKey ? { "x-amap-key": webKey } : {},
  });
  const data = await res.json();
  if (data.code !== 0 || !data.data) {
    throw new Error(data.message || "IP 定位失败");
  }
  const d = data.data;
  if (d.lng == null || d.lat == null) {
    throw new Error("IP 定位无坐标，请手动选点");
  }
  return {
    lng: Number(d.lng),
    lat: Number(d.lat),
    address: d.address || d.city || "IP粗定位",
    city: d.city || "",
    accuracy: 5000,
    source: "amap-ip",
    rough: true,
    fromCache: false,
  };
}

async function reverseGeocode(lng, lat, opts = {}) {
  const cfg =
    typeof getAmapConfig === "function"
      ? getAmapConfig()
      : { webKey: AMAP_KEY, key: AMAP_KEY };
  const webKey = cfg.webKey || cfg.key || AMAP_KEY || "";
  const qs = new URLSearchParams({
    lng: String(lng),
    lat: String(lat),
  });
  if (webKey) qs.set("key", webKey);
  if (opts.coordType) qs.set("coordType", opts.coordType);

  const res = await fetch(`/api/geocode/reverse?${qs.toString()}`, {
    headers: webKey ? { "x-amap-key": webKey } : {},
  });
  const data = await res.json();
  if (data.code !== 0 || !data.data?.address) {
    throw new Error(data.message || "无法解析成具体地址");
  }
  return data.data;
}

function openAmapApp(lng, lat, name = "上门地址") {
  const url =
    `https://uri.amap.com/marker?position=${lng},${lat}` +
    `&name=${encodeURIComponent(name)}&coordinate=gaode&callnative=1`;
  window.open(url, "_blank");
}

/**
 * @param {{ force?: boolean }} opts force=true 时忽略缓存，强制重新定位
 * 优先浏览器定位；被拒绝/失败时自动改用 IP 粗定位（城市级）
 */
async function locateAddressByAmap(opts = {}) {
  const force = opts === true || opts.force === true;
  if (!force) {
    const cached = readLocateCache();
    if (cached) {
      return { ...cached, fromCache: true };
    }
  } else {
    clearLocateCache();
  }

  try {
    const pos = await getCurrentPosition(); // 浏览器返回 WGS84
    const geo = await reverseGeocode(pos.lng, pos.lat, { coordType: "wgs84" });
    const gcj = wgs84ToGcj02(pos.lng, pos.lat);
    const result = {
      lng: gcj.lng,
      lat: gcj.lat,
      wgsLng: pos.lng,
      wgsLat: pos.lat,
      address: geo.address,
      city: geo.city || "",
      accuracy: pos.accuracy,
      source: geo.source,
      fromCache: false,
    };
    writeLocateCache(result);
    return result;
  } catch (err) {
    // 权限拒绝 / 超时等：IP 兜底，保证管家页仍能自动筛附近
    try {
      const ipLoc = await locateByIpFallback();
      writeLocateCache(ipLoc);
      return ipLoc;
    } catch (_) {
      throw err.code === 1
        ? new Error("定位被拒绝，已尝试 IP 定位仍失败，请点「手动选点」或在浏览器允许位置权限")
        : err;
    }
  }
}
