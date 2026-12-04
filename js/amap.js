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

/** 浏览器是否允许精确定位（非 https / 非 localhost 的局域网 IP 会被禁） */
function getBrowserGeoBlockInfo() {
  if (!navigator.geolocation) {
    return {
      blocked: true,
      code: "no-api",
      message: "当前浏览器不支持定位，请用下方省市区或手动选点",
    };
  }
  const host = String(location.hostname || "");
  const isLoopback =
    host === "localhost" || host === "127.0.0.1" || host === "[::1]";
  // http://192.168.x.x 等局域网地址：Chrome/Edge 直接拒绝 geolocation
  if (!window.isSecureContext && !isLoopback) {
    return {
      blocked: true,
      code: "insecure",
      message:
        `当前是用 ${location.protocol}//${host} 打开的，浏览器禁止精确定位。` +
        `请改用本机 http://127.0.0.1:3000 打开，并允许位置权限；或直接选下方省市区 / 点「手动选点」搜索`,
    };
  }
  return { blocked: false, code: "", message: "" };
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
  const block = getBrowserGeoBlockInfo();
  if (block.blocked) {
    const e = new Error(block.message);
    e.code = block.code === "insecure" ? 1 : 2;
    e.geoBlock = block.code;
    throw e;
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

  // 电脑端 GPS 弱，超时缩短，尽快降级到城市/IP，避免按钮一直「定位中」
  const isMobile = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent || "");
  const hiTimeout = isMobile ? 10000 : 5000;
  const lowTimeout = isMobile ? 12000 : 6000;

  try {
    return await tryOnce({
      enableHighAccuracy: true,
      timeout: hiTimeout,
      maximumAge: 60000,
    });
  } catch (_) {
    // 电脑/权限受限时，改用低精度再试一次
    try {
      return await tryOnce({
        enableHighAccuracy: false,
        timeout: lowTimeout,
        maximumAge: 5 * 60 * 1000,
      });
    } catch (err) {
      let msg = "定位失败，请检查定位权限";
      if (err && err.code === 1) {
        msg =
          "定位被拒绝：请在浏览器地址栏允许位置权限，并打开系统「位置服务」";
      }
      if (err && err.code === 2) msg = "暂时获取不到位置，请检查系统定位是否开启";
      if (err && err.code === 3) msg = "定位超时，请重试或改用手动选点";
      const e = new Error(msg);
      e.code = err?.code;
      throw e;
    }
  }
}

/** 按城市名解析中心点（浏览器 GPS 不可用时的可靠兜底） */
async function locateByCityName(cityName) {
  const keyword = String(cityName || "").trim().replace(/不限|全部/g, "");
  if (!keyword) throw new Error("请先选择城市");
  const cfg =
    typeof getAmapConfig === "function"
      ? getAmapConfig()
      : { webKey: AMAP_KEY, key: AMAP_KEY };
  const webKey = cfg.webKey || cfg.key || AMAP_KEY || "";
  const qs = new URLSearchParams({ keyword });
  if (webKey) qs.set("key", webKey);
  const res = await fetch(`/api/geocode/place?${qs.toString()}`, {
    headers: webKey ? { "x-amap-key": webKey } : {},
  });
  const data = await res.json();
  if (data.code !== 0) throw new Error(data.message || "城市解析失败");
  const hit = (data.data?.list || []).find(
    (p) => Number.isFinite(Number(p.lng)) && Number.isFinite(Number(p.lat))
  );
  if (!hit) throw new Error("找不到该城市坐标，请手动选点");
  const city =
    (typeof extractCity === "function"
      ? extractCity(hit.label || hit.name || "", hit.city || keyword)
      : hit.city || keyword) || keyword;
  return {
    lng: Number(hit.lng),
    lat: Number(hit.lat),
    address: hit.label || hit.name || city,
    city,
    accuracy: 8000,
    source: "city-select",
    rough: true,
    fromCache: false,
  };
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
 * @param {{ force?: boolean, preferredCity?: string }} opts
 * 优先浏览器精确定位 → 所选城市中心 → IP 粗定位
 */
async function locateAddressByAmap(opts = {}) {
  const force = opts === true || opts.force === true;
  const preferredCity = String(opts.preferredCity || "").trim();
  if (!force) {
    const cached = readLocateCache();
    if (cached) {
      return { ...cached, fromCache: true };
    }
  } else {
    clearLocateCache();
  }

  const block = getBrowserGeoBlockInfo();
  let geoErr = null;

  if (!block.blocked) {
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
        source: geo.source || "browser",
        rough: false,
        fromCache: false,
      };
      writeLocateCache(result);
      return result;
    } catch (err) {
      geoErr = err;
    }
  } else {
    geoErr = new Error(block.message);
    geoErr.geoBlock = block.code;
  }

  // 浏览器不可用：优先用页面已选城市（比出口 IP 准得多）
  if (preferredCity && preferredCity !== "不限") {
    try {
      const cityLoc = await locateByCityName(preferredCity);
      writeLocateCache(cityLoc);
      return cityLoc;
    } catch (_) {}
  }

  try {
    const ipLoc = await locateByIpFallback();
    writeLocateCache(ipLoc);
    return ipLoc;
  } catch (_) {
    if (geoErr?.geoBlock === "insecure") throw geoErr;
    throw geoErr?.code === 1
      ? new Error(
          "定位被拒绝，请允许浏览器位置权限，或改用下方省市区 / 手动选点"
        )
      : geoErr || new Error("定位失败，请手动选点");
  }
}
