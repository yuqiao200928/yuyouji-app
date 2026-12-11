/**
 * 山海行纪 · 多源实时 API 连接器（双引擎：本地代理优先 + 浏览器直连回退）
 *
 * 免 Key 实时接口（打开即用，file:// 与 http:// 均可直连）：
 *   1. Open-Meteo 实时天气、体感、未来 5 日预报与穿衣建议
 *   2. ExchangeRate-API / Frankfurter 港澳与跨境实时汇率（HKD / MOP <-> CNY）
 *   3. Wikipedia REST API & Wikimedia Commons 开源实景图库
 *
 * 可选 Key 扩展接口（填入即生效，通过 ./start.sh 本地代理彻底解决 CORS）：
 *   4. 高德地图 Web 服务 API（实时 POI 评分、人均、地址、电话、营业时间与商户实拍图）
 *   5. Google Places API New（拉取全球游客真实评论原文 + 用户实拍图）
 *   6. TripAdvisor Content API（拉取猫途鹰真实评论 + 实拍图）
 *   7. Unsplash / Pexels 旅行摄影图库
 */

(function () {
  const STORAGE_KEY = "shanhai_travel_api_config_v2";
  const cache = new Map();

  const DEFAULT_CONFIG = {
    enableWeather: true,
    enableFx: true,
    enableWiki: true,
    amapKey: "",
    googlePlacesKey: "",
    tripadvisorKey: "",
    unsplashKey: "",
    pexelsKey: "",
  };

  let proxyInfo = {
    checked: false,
    available: false,
    mode: "static",
    server: "",
    configuredOnServer: {},
  };

  function getConfig() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem("shanhai_travel_api_config_v1");
      if (!raw) return { ...DEFAULT_CONFIG };
      return { ...DEFAULT_CONFIG, ...JSON.parse(raw) };
    } catch {
      return { ...DEFAULT_CONFIG };
    }
  }

  function saveConfig(next) {
    const merged = { ...DEFAULT_CONFIG, ...next };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
    cache.clear();
    return merged;
  }

  function resetConfig() {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem("shanhai_travel_api_config_v1");
    cache.clear();
    return { ...DEFAULT_CONFIG };
  }

  function authHeaders(cfg) {
    const h = {};
    if (cfg.amapKey) h["X-Amap-Key"] = cfg.amapKey.trim();
    if (cfg.googlePlacesKey) h["X-Google-Places-Key"] = cfg.googlePlacesKey.trim();
    if (cfg.tripadvisorKey) h["X-Tripadvisor-Key"] = cfg.tripadvisorKey.trim();
    if (cfg.unsplashKey) h["X-Unsplash-Key"] = cfg.unsplashKey.trim();
    if (cfg.pexelsKey) h["X-Pexels-Key"] = cfg.pexelsKey.trim();
    return h;
  }

  async function fetchJsonWithTimeout(url, options = {}, timeoutMs = 9000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { ...options, signal: controller.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  }

  function stripHtml(html) {
    if (!html) return "";
    return String(html).replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
  }

  function wmoLabel(code) {
    const map = {
      0: ["晴朗", "☀️"],
      1: ["大部晴朗", "🌤️"],
      2: ["局部多云", "⛅"],
      3: ["阴天", "☁️"],
      45: ["有雾", "🌫️"],
      48: ["冻雾", "🌫️"],
      51: ["毛毛细雨", "🌦️"],
      53: ["小雨", "🌦️"],
      55: ["阵雨", "🌧️"],
      61: ["小雨", "🌧️"],
      63: ["中雨", "🌧️"],
      65: ["大雨", "⛈️"],
      71: ["小雪", "🌨️"],
      73: ["中雪", "❄️"],
      75: ["大雪", "❄️"],
      80: ["阵雨", "🌦️"],
      81: ["较强阵雨", "🌧️"],
      82: ["暴雨", "⛈️"],
      95: ["雷阵雨", "⛈️"],
    };
    return map[Number(code)] || ["多云", "🌤️"];
  }

  function dressingAdvice(temp, precipProb) {
    const parts = [];
    if (temp >= 28) parts.push("天气炎热，建议透气体恤、防晒帽与墨镜");
    else if (temp >= 21) parts.push("体感舒适偏暖，短袖或薄衬衫加一件轻薄防风外套即可");
    else if (temp >= 14) parts.push("秋凉宜人，长袖配卫衣或风衣最适合暴走 Citywalk");
    else if (temp >= 6) parts.push("早晚偏冷，建议针织衫叠穿大衣或轻羽绒");
    else parts.push("寒冷模式，务必穿厚羽绒服、围巾与防风手套");

    if (precipProb >= 50) parts.push("降雨概率较高，建议随身带晴雨伞");
    else if (precipProb >= 25) parts.push("偶有阵雨可能，轻装可备折叠伞");
    return parts.join("；") + "。";
  }

  /**
   * 检测是否运行在本地代理模式（./start.sh -> http://127.0.0.1:8765）
   */
  async function detectProxy(force = false) {
    if (proxyInfo.checked && !force) return proxyInfo;
    if (window.location.protocol === "file:") {
      proxyInfo = { checked: true, available: false, mode: "static", server: "", configuredOnServer: {} };
      return proxyInfo;
    }
    try {
      const data = await fetchJsonWithTimeout("/api/status", {}, 2500);
      proxyInfo = {
        checked: true,
        available: !!data?.ok,
        mode: data?.mode || "local-proxy",
        server: data?.server || "scripts/server.py",
        configuredOnServer: data?.configuredOnServer || {},
      };
    } catch {
      proxyInfo = { checked: true, available: false, mode: "static", server: "", configuredOnServer: {} };
    }
    return proxyInfo;
  }

  function hasProviderKey(keyName) {
    const cfg = getConfig();
    return Boolean((cfg[keyName] || "").trim() || proxyInfo.configuredOnServer?.[keyName]);
  }

  async function saveKeysToLocalServer(cfg) {
    const info = await detectProxy();
    if (!info.available) return { ok: false, message: "未运行本地代理服务" };
    const res = await fetchJsonWithTimeout("/api/save-local-keys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        amapKey: cfg.amapKey || "",
        googlePlacesKey: cfg.googlePlacesKey || "",
        tripadvisorKey: cfg.tripadvisorKey || "",
        unsplashKey: cfg.unsplashKey || "",
        pexelsKey: cfg.pexelsKey || "",
      }),
    });
    await detectProxy(true);
    return res;
  }

  /**
   * 1. Open-Meteo 实时天气与 5 日预报（免 Key）
   */
  async function fetchWeather(lat, lng) {
    const cfg = getConfig();
    if (!cfg.enableWeather || lat == null || lng == null) return null;
    const key = `weather:${lat}:${lng}`;
    if (cache.has(key)) return cache.get(key);

    const pInfo = await detectProxy();
    if (pInfo.available) {
      try {
        const res = await fetchJsonWithTimeout(
          `/api/weather?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`
        );
        if (res?.ok) {
          cache.set(key, res);
          return res;
        }
      } catch {
        // fallback to direct browser call
      }
    }

    try {
      const url =
        `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lng)}` +
        "&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m" +
        "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max" +
        "&forecast_days=5&timezone=auto";
      const aqUrl =
        `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lng)}` +
        "&current=us_aqi,pm2_5,uv_index&timezone=auto";
      const [data, aqRes] = await Promise.all([
        fetchJsonWithTimeout(url),
        fetchJsonWithTimeout(aqUrl).catch(() => null),
      ]);
      const cur = data.current || {};
      const daily = data.daily || {};
      const [label, icon] = wmoLabel(cur.weather_code);
      const days = (daily.time || []).map((date, idx) => {
        const [dlabel, dicon] = wmoLabel((daily.weather_code || [])[idx]);
        return {
          date,
          label: dlabel,
          icon: dicon,
          tMax: Math.round((daily.temperature_2m_max || [])[idx] ?? 0),
          tMin: Math.round((daily.temperature_2m_min || [])[idx] ?? 0),
          precipProb: Math.round((daily.precipitation_probability_max || [])[idx] ?? 0),
        };
      });
      const aq = aqRes?.current;
      const aqiVal = aq?.us_aqi != null ? Math.round(Number(aq.us_aqi)) : null;
      const airQuality =
        aqiVal != null
          ? {
              aqi: aqiVal,
              level: aqiVal <= 50 ? "优" : aqiVal <= 100 ? "良" : aqiVal <= 150 ? "轻度污染" : "污染",
              pm25: aq.pm2_5 != null ? Math.round(Number(aq.pm2_5) * 10) / 10 : null,
              uv: aq.uv_index != null ? Math.round(Number(aq.uv_index) * 10) / 10 : null,
            }
          : null;
      const tempVal = Number(cur.temperature_2m ?? 20);
      const result = {
        ok: true,
        provider: "Open-Meteo + AQI",
        current: {
          temp: Math.round(tempVal * 10) / 10,
          feelsLike: Math.round(Number(cur.apparent_temperature ?? tempVal) * 10) / 10,
          humidity: cur.relative_humidity_2m,
          windKmh: cur.wind_speed_10m,
          label,
          icon,
          time: cur.time || "",
        },
        airQuality,
        advice: dressingAdvice(tempVal, days[0]?.precipProb || 0),
        daily: days,
      };
      cache.set(key, result);
      return result;
    } catch {
      return null;
    }
  }

  /**
   * 2. 实时汇率查询（免 Key，自动用于香港 HKD / 澳门 MOP）
   */
  async function fetchFxRate(base = "HKD", target = "CNY") {
    const cfg = getConfig();
    if (!cfg.enableFx || !base || base === target) return null;
    const key = `fx:${base}:${target}`;
    if (cache.has(key)) return cache.get(key);

    const pInfo = await detectProxy();
    if (pInfo.available) {
      try {
        const res = await fetchJsonWithTimeout(
          `/api/fx?base=${encodeURIComponent(base)}&target=${encodeURIComponent(target)}`
        );
        if (res?.ok) {
          cache.set(key, res);
          return res;
        }
      } catch {
        // fallback below
      }
    }

    try {
      const data = await fetchJsonWithTimeout(`https://open.er-api.com/v6/latest/${encodeURIComponent(base)}`);
      const rate = data?.rates?.[target];
      if (rate) {
        const result = {
          ok: true,
          base,
          target,
          rate: Math.round(rate * 10000) / 10000,
          inverseRate: Math.round((1 / rate) * 10000) / 10000,
          updatedAt: data.time_last_update_utc || "",
          provider: "ExchangeRate-API (免 Key)",
        };
        cache.set(key, result);
        return result;
      }
    } catch {
      // secondary fallback
    }

    try {
      const fbBase = base === "MOP" ? "HKD" : base;
      const data = await fetchJsonWithTimeout(
        `https://api.frankfurter.app/latest?from=${encodeURIComponent(fbBase)}&to=${encodeURIComponent(target)}`
      );
      const rawRate = data?.rates?.[target];
      if (!rawRate) return null;
      const rate = base === "MOP" ? rawRate / 1.03 : rawRate;
      const result = {
        ok: true,
        base,
        target,
        rate: Math.round(rate * 10000) / 10000,
        inverseRate: Math.round((1 / rate) * 10000) / 10000,
        updatedAt: data.date || "",
        provider: "Frankfurter ECB (免 Key)",
      };
      cache.set(key, result);
      return result;
    } catch {
      return null;
    }
  }

  /**
   * 3. Wikipedia 中文词条摘要（免 Key）
   */
  async function fetchWikiSummary(title) {
    const cfg = getConfig();
    if (!cfg.enableWiki || !title) return null;
    const key = `wiki:${title}`;
    if (cache.has(key)) return cache.get(key);

    const pInfo = await detectProxy();
    if (pInfo.available && pInfo.mode === "cloud-serverless") {
      try {
        const res = await fetchJsonWithTimeout(`/api/wiki/summary?title=${encodeURIComponent(title)}`);
        if (res?.ok && res.extract) {
          cache.set(key, res);
          return res;
        }
      } catch {
        // fallback direct
      }
    }

    try {
      const url = `https://zh.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`;
      const data = await fetchJsonWithTimeout(url);
      const result = {
        title: data.title || title,
        extract: data.extract || "",
        thumbnail: data.thumbnail?.source || "",
        pageUrl: data.content_urls?.desktop?.page || `https://zh.wikipedia.org/wiki/${encodeURIComponent(title)}`,
        source: "中文维基百科",
      };
      cache.set(key, result);
      return result;
    } catch {
      return null;
    }
  }

  /**
   * 4. Wikimedia Commons / Wikipedia 实景照片（免 Key，云端优先走边缘加速）
   */
  async function fetchWikimediaPhoto(queryItem) {
    const cfg = getConfig();
    if (!cfg.enableWiki || !queryItem) return null;
    const key = `commons:${queryItem.wikiTitle || queryItem.query}`;
    if (cache.has(key)) return cache.get(key);

    const pInfo = await detectProxy();
    if (pInfo.available && pInfo.mode === "cloud-serverless") {
      try {
        const qs = new URLSearchParams({
          wikiTitle: queryItem.wikiTitle || "",
          query: queryItem.query || "",
          label: queryItem.label || "",
        });
        const res = await fetchJsonWithTimeout(`/api/wiki/photo?${qs.toString()}`);
        if (res?.ok && res.photo) {
          cache.set(key, res.photo);
          return res.photo;
        }
      } catch {
        // fallback direct
      }
    }

    if (queryItem.wikiTitle) {
      try {
        const summaryUrl = `https://zh.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(queryItem.wikiTitle)}`;
        const summary = await fetchJsonWithTimeout(summaryUrl);
        const orig = summary?.originalimage?.source || "";
        const thumb = summary?.thumbnail?.source || "";
        const candidate = orig || thumb;
        const isPhoto =
          /\.(jpe?g|webp)(\?|$)/i.test(orig || thumb) &&
          !/\.svg|logo|icon|flag|map|locator|emblem|seal|coat_of_arms/i.test(candidate);
        if (isPhoto) {
          const photo = {
            label: queryItem.label || queryItem.wikiTitle,
            url: thumb || orig,
            fullUrl: orig || thumb,
            credit: "Wikimedia / Wikipedia 实景",
            sourceUrl: summary.content_urls?.desktop?.page || "",
            provider: "Wikimedia",
          };
          cache.set(key, photo);
          return photo;
        }
      } catch {
        // Fallback to Commons search
      }
    }

    try {
      const commonsUrl =
        "https://commons.wikimedia.org/w/api.php?action=query&generator=search" +
        "&gsrnamespace=6&gsrlimit=6&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=960" +
        "&format=json&origin=*&gsrsearch=" +
        encodeURIComponent(queryItem.query || queryItem.label);

      const data = await fetchJsonWithTimeout(commonsUrl);
      const pages = Object.values(data?.query?.pages || {});
      const valid = pages.find((p) => {
        const info = p?.imageinfo?.[0];
        const orig = info?.url || "";
        const u = info?.thumburl || orig;
        return /\.(jpe?g|webp)(\?|$)/i.test(orig) && !/map|locator|logo|icon|flag|svg|route|diagram/i.test(`${p.title || ""} ${orig}`);
      });

      if (!valid) return null;
      const info = valid.imageinfo[0];
      const artist = stripHtml(info.extmetadata?.Artist?.value) || "Wikimedia Contributor";
      const license = stripHtml(info.extmetadata?.LicenseShortName?.value) || "CC";
      const photo = {
        label: queryItem.label || queryItem.query,
        url: info.thumburl || info.url,
        fullUrl: info.url || info.thumburl,
        credit: `${artist.slice(0, 36)} (${license})`,
        sourceUrl: info.descriptionurl || "",
        provider: "Wikimedia Commons",
      };
      cache.set(key, photo);
      return photo;
    } catch {
      return null;
    }
  }

  /**
   * 5. 高德地图 POI 实时详情与商户实拍图（可选 Key）
   */
  async function fetchAmapPoi(keyword, city) {
    const cfg = getConfig();
    await detectProxy();
    if (!hasProviderKey("amapKey") || !keyword) return null;
    const key = `amap:${city}:${keyword}`;
    if (cache.has(key)) return cache.get(key);

    if (proxyInfo.available) {
      try {
        const res = await fetchJsonWithTimeout(
          `/api/amap/poi?keyword=${encodeURIComponent(keyword)}&city=${encodeURIComponent(city || "")}`,
          { headers: authHeaders(cfg) }
        );
        if (res?.ok && res.poi) {
          cache.set(key, res.poi);
          return res.poi;
        }
      } catch {
        // fallback below
      }
    }

    if (!cfg.amapKey) return null;
    try {
      const url =
        `https://restapi.amap.com/v3/place/text?key=${encodeURIComponent(cfg.amapKey.trim())}` +
        `&keywords=${encodeURIComponent(keyword)}&city=${encodeURIComponent(city || "")}&extensions=all&offset=1&page=1`;
      const data = await fetchJsonWithTimeout(url);
      const poi = data?.pois?.[0];
      if (!poi) return null;
      const result = {
        name: poi.name,
        address: typeof poi.address === "string" ? poi.address : "",
        rating: poi.biz_ext?.rating && poi.biz_ext.rating.length ? poi.biz_ext.rating : "",
        cost: poi.biz_ext?.cost && poi.biz_ext.cost.length ? poi.biz_ext.cost : "",
        openTime: typeof poi.biz_ext?.open_time === "string" ? poi.biz_ext.open_time : "",
        tel: typeof poi.tel === "string" ? poi.tel : "",
        photos: (poi.photos || []).map((p) => p?.url).filter(Boolean).slice(0, 3),
      };
      cache.set(key, result);
      return result;
    } catch {
      return null;
    }
  }

  /**
   * 6. Google Places API 实时游客评价与用户实拍图（通过本地代理）
   */
  async function fetchGooglePlacesLive(guide) {
    const cfg = getConfig();
    await detectProxy();
    if (!proxyInfo.available || !hasProviderKey("googlePlacesKey")) {
      return { reviews: [], photos: [], needsProxy: !!cfg.googlePlacesKey && !proxyInfo.available };
    }

    const queries = guide.externalQueries?.googlePlaceQueries || [`${guide.englishName || guide.name} attraction`];
    const settled = await Promise.allSettled(
      queries.slice(0, 4).map((q) =>
        fetchJsonWithTimeout(`/api/google/reviews?query=${encodeURIComponent(q)}&lang=zh-CN`, {
          headers: authHeaders(cfg),
        })
      )
    );

    const reviews = [];
    const photos = [];
    for (const s of settled) {
      if (s.status === "fulfilled" && s.value?.ok) {
        reviews.push(...(s.value.reviews || []));
        photos.push(...(s.value.photos || []));
      }
    }
    return { reviews, photos, needsProxy: false };
  }

  /**
   * 7. TripAdvisor Content API 实时旅客评价与实拍图（通过本地代理）
   */
  async function fetchTripAdvisorLive(guide) {
    const cfg = getConfig();
    await detectProxy();
    if (!proxyInfo.available || !hasProviderKey("tripadvisorKey")) {
      return { reviews: [], photos: [], needsProxy: !!cfg.tripadvisorKey && !proxyInfo.available };
    }

    const queries = guide.externalQueries?.tripadvisorQueries || [guide.englishName || guide.name];
    const settled = await Promise.allSettled(
      queries.slice(0, 3).map((q) =>
        fetchJsonWithTimeout(`/api/tripadvisor/reviews?query=${encodeURIComponent(q)}`, {
          headers: authHeaders(cfg),
        })
      )
    );

    const reviews = [];
    const photos = [];
    for (const s of settled) {
      if (s.status === "fulfilled" && s.value?.ok) {
        reviews.push(...(s.value.reviews || []));
        photos.push(...(s.value.photos || []));
      }
    }
    return { reviews, photos, needsProxy: false };
  }

  /**
   * 8. Unsplash & Pexels 实景照片
   */
  async function fetchUnsplashPhotos(query, count = 4) {
    const cfg = getConfig();
    await detectProxy();
    if (!hasProviderKey("unsplashKey") || !query) return [];
    const key = `unsplash:${query}:${count}`;
    if (cache.has(key)) return cache.get(key);

    if (proxyInfo.available) {
      try {
        const res = await fetchJsonWithTimeout(
          `/api/unsplash?query=${encodeURIComponent(query)}&count=${count}`,
          { headers: authHeaders(cfg) }
        );
        if (res?.ok && res.photos?.length) {
          cache.set(key, res.photos);
          return res.photos;
        }
      } catch {
        // fallback below
      }
    }

    if (!cfg.unsplashKey) return [];
    try {
      const url = `https://api.unsplash.com/search/photos?query=${encodeURIComponent(query)}&per_page=${count}&orientation=landscape`;
      const data = await fetchJsonWithTimeout(url, {
        headers: { Authorization: `Client-ID ${cfg.unsplashKey.trim()}` },
      });
      const photos = (data.results || []).map((item) => ({
        label: item.alt_description || query,
        url: item.urls?.regular || item.urls?.small,
        fullUrl: item.urls?.full || item.urls?.regular,
        credit: `Photo by ${item.user?.name || "Unsplash"}`,
        sourceUrl: item.links?.html || "https://unsplash.com",
        provider: "Unsplash",
      }));
      cache.set(key, photos);
      return photos;
    } catch {
      return [];
    }
  }

  async function fetchPexelsPhotos(query, count = 4) {
    const cfg = getConfig();
    await detectProxy();
    if (!hasProviderKey("pexelsKey") || !query) return [];
    const key = `pexels:${query}:${count}`;
    if (cache.has(key)) return cache.get(key);

    if (proxyInfo.available) {
      try {
        const res = await fetchJsonWithTimeout(
          `/api/pexels?query=${encodeURIComponent(query)}&count=${count}`,
          { headers: authHeaders(cfg) }
        );
        if (res?.ok && res.photos?.length) {
          cache.set(key, res.photos);
          return res.photos;
        }
      } catch {
        // fallback below
      }
    }

    if (!cfg.pexelsKey) return [];
    try {
      const url = `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&per_page=${count}&orientation=landscape`;
      const data = await fetchJsonWithTimeout(url, {
        headers: { Authorization: cfg.pexelsKey.trim() },
      });
      const photos = (data.photos || []).map((item) => ({
        label: item.alt || query,
        url: item.src?.large || item.src?.medium,
        fullUrl: item.src?.original || item.src?.large,
        credit: `Photo by ${item.photographer || "Pexels"}`,
        sourceUrl: item.url || "https://www.pexels.com",
        provider: "Pexels",
      }));
      cache.set(key, photos);
      return photos;
    } catch {
      return [];
    }
  }

  /**
   * 聚合拉取目的地实时实景图库（Wikimedia + Unsplash + Pexels）
   */
  async function fetchDestinationGallery(guide) {
    const cfg = getConfig();
    await detectProxy();
    const results = [];
    const errors = [];

    if (cfg.enableWiki && guide.wikiQueries?.commonsQueries?.length) {
      const settled = await Promise.allSettled(
        guide.wikiQueries.commonsQueries.map((q) => fetchWikimediaPhoto(q))
      );
      let wikiCount = 0;
      for (const item of settled) {
        if (item.status === "fulfilled" && item.value) {
          results.push(item.value);
          wikiCount++;
        }
      }
      if (wikiCount === 0) errors.push("Wikimedia/Wikipedia 实景接口当前不可达或离线");
    }

    const enQuery = `${guide.englishName || guide.name} travel skyline street`;
    if (hasProviderKey("unsplashKey")) {
      const unsplash = await fetchUnsplashPhotos(enQuery, 4);
      if (unsplash.length) results.push(...unsplash);
      else errors.push("Unsplash 接口无返回（请检查 Key 或网络）");
    }

    if (hasProviderKey("pexelsKey")) {
      const pexels = await fetchPexelsPhotos(enQuery, 4);
      if (pexels.length) results.push(...pexels);
      else errors.push("Pexels 接口无返回（请检查 Key 或网络）");
    }

    return { photos: results, errors };
  }

  /**
   * 一键诊断任意数据源的实时连通性与延迟
   */
  async function pingProvider(provider, draftConfig) {
    const cfg = draftConfig || getConfig();
    const pInfo = await detectProxy();
    const t0 = performance.now();

    if (pInfo.available) {
      try {
        const res = await fetchJsonWithTimeout(`/api/ping?provider=${encodeURIComponent(provider)}`, {
          headers: authHeaders(cfg),
        });
        return res;
      } catch (err) {
        return { ok: false, provider, latencyMs: Math.round(performance.now() - t0), message: `代理调用失败：${err.message}` };
      }
    }

    // Direct browser ping fallback
    try {
      if (provider === "open-meteo") {
        const w = await fetchWeather(22.3193, 114.1694);
        return {
          ok: !!w,
          provider,
          latencyMs: Math.round(performance.now() - t0),
          message: w ? `香港实时 ${w.current.temp}°C ${w.current.label}` : "连接失败或离线",
        };
      }
      if (provider === "fx") {
        const fx = await fetchFxRate("HKD", "CNY");
        return {
          ok: !!fx,
          provider,
          latencyMs: Math.round(performance.now() - t0),
          message: fx ? `1 HKD ≈ ¥${fx.rate} CNY` : "汇率接口不可达或离线",
        };
      }
      if (provider === "wiki") {
        const wk = await fetchWikiSummary("香港");
        return {
          ok: !!wk,
          provider,
          latencyMs: Math.round(performance.now() - t0),
          message: wk ? "中文维基百科连通正常" : "维基百科当前不可达（可能需跨境网络）",
        };
      }
      if (provider === "amap") {
        if (!cfg.amapKey) return { ok: false, provider, latencyMs: 0, message: "尚未填写高德 API Key" };
        const url = `https://restapi.amap.com/v3/place/text?key=${encodeURIComponent(cfg.amapKey.trim())}&keywords=%E5%A4%A7%E9%A6%86&city=%E9%A6%99%E6%B8%AF&offset=1`;
        const d = await fetchJsonWithTimeout(url);
        const ok = d?.status === "1" && d?.pois?.length > 0;
        return {
          ok,
          provider,
          latencyMs: Math.round(performance.now() - t0),
          message: ok ? `命中 POI：${d.pois[0].name}` : d?.info || "Key 无效或配额异常",
        };
      }
      if (provider === "google" || provider === "tripadvisor") {
        return {
          ok: false,
          provider,
          latencyMs: 0,
          message: "该接口受浏览器 CORS 限制，请运行 ./start.sh 通过本地代理打开后一键测试与生效",
        };
      }
      if (provider === "unsplash") {
        if (!cfg.unsplashKey) return { ok: false, provider, latencyMs: 0, message: "尚未填写 Unsplash Access Key" };
        const res = await fetchJsonWithTimeout("https://api.unsplash.com/search/photos?query=Hong+Kong&per_page=1", {
          headers: { Authorization: `Client-ID ${cfg.unsplashKey.trim()}` },
        });
        return {
          ok: !!(res?.results?.length),
          provider,
          latencyMs: Math.round(performance.now() - t0),
          message: res?.results?.length ? "Unsplash 图库连通正常" : "无返回结果",
        };
      }
      if (provider === "pexels") {
        if (!cfg.pexelsKey) return { ok: false, provider, latencyMs: 0, message: "尚未填写 Pexels API Key" };
        const res = await fetchJsonWithTimeout("https://api.pexels.com/v1/search?query=Hong+Kong&per_page=1", {
          headers: { Authorization: cfg.pexelsKey.trim() },
        });
        return {
          ok: !!(res?.photos?.length),
          provider,
          latencyMs: Math.round(performance.now() - t0),
          message: res?.photos?.length ? "Pexels 图库连通正常" : "无返回结果",
        };
      }
    } catch (err) {
      return { ok: false, provider, latencyMs: Math.round(performance.now() - t0), message: `请求失败：${err.message}` };
    }
    return { ok: false, provider, latencyMs: 0, message: "未知数据源" };
  }

  window.TravelApiConnectors = {
    getConfig,
    saveConfig,
    resetConfig,
    detectProxy,
    hasProviderKey,
    saveKeysToLocalServer,
    fetchWeather,
    fetchFxRate,
    fetchWikiSummary,
    fetchWikimediaPhoto,
    fetchAmapPoi,
    fetchGooglePlacesLive,
    fetchTripAdvisorLive,
    fetchUnsplashPhotos,
    fetchPexelsPhotos,
    fetchDestinationGallery,
    pingProvider,
  };
})();
