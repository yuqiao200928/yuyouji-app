/**
 * 山海行纪 · Cloudflare Pages Functions 云端 API 代理
 * 路由：/api/* （自动对应 functions/api/[[path]].js）
 *
 * 在 Cloudflare Pages 后台 Settings -> Environment Variables 配置可选密钥：
 *   AMAP_API_KEY
 *   GOOGLE_PLACES_API_KEY
 *   TRIPADVISOR_API_KEY
 *   UNSPLASH_ACCESS_KEY
 *   PEXELS_API_KEY
 */

const USER_AGENT = "ShanHaiTravelAtlas-Cloudflare/1.0";

function jsonResp(payload, status = 200, maxAge = 0) {
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": maxAge > 0 ? `public, max-age=${maxAge}` : "no-store",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers":
      "Content-Type, X-Amap-Key, X-Google-Places-Key, X-Tripadvisor-Key, X-Unsplash-Key, X-Pexels-Key",
  };
  return new Response(JSON.stringify(payload), { status, headers });
}

function wmoWeatherLabel(code) {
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

function resolveKey(request, env, headerName, envName) {
  const h = (request.headers.get(headerName) || "").trim();
  if (h) return h;
  return String(env?.[envName] || "").trim();
}

async function fetchJson(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      "User-Agent": USER_AGENT,
      Accept: "application/json",
      ...(options.headers || {}),
    },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await res.json();
}

function aqiLevelLabel(aqi) {
  const n = Number(aqi);
  if (Number.isNaN(n)) return "";
  if (n <= 50) return "优";
  if (n <= 100) return "良";
  if (n <= 150) return "轻度污染";
  if (n <= 200) return "中度污染";
  return "重度污染";
}

async function handleWeather(lat, lng) {
  const weatherUrl =
    `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lng)}` +
    "&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m" +
    "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max" +
    "&forecast_days=5&timezone=auto";
  const aqiUrl =
    `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lng)}` +
    "&current=us_aqi,pm2_5,uv_index&timezone=auto";

  const [wSettled, aSettled] = await Promise.allSettled([fetchJson(weatherUrl), fetchJson(aqiUrl)]);
  if (wSettled.status !== "fulfilled") throw wSettled.reason;
  const data = wSettled.value;
  const aqData = aSettled.status === "fulfilled" ? aSettled.value?.current : null;

  const cur = data.current || {};
  const daily = data.daily || {};
  const [label, icon] = wmoWeatherLabel(cur.weather_code);
  const days = (daily.time || []).map((date, idx) => {
    const [dlabel, dicon] = wmoWeatherLabel((daily.weather_code || [])[idx]);
    return {
      date,
      label: dlabel,
      icon: dicon,
      tMax: Math.round((daily.temperature_2m_max || [])[idx] ?? 0),
      tMin: Math.round((daily.temperature_2m_min || [])[idx] ?? 0),
      precipProb: Math.round((daily.precipitation_probability_max || [])[idx] ?? 0),
    };
  });
  const tempVal = Number(cur.temperature_2m ?? 20);
  const airQuality =
    aqData && aqData.us_aqi != null
      ? {
          aqi: Math.round(Number(aqData.us_aqi)),
          level: aqiLevelLabel(aqData.us_aqi),
          pm25: aqData.pm2_5 != null ? Math.round(Number(aqData.pm2_5) * 10) / 10 : null,
          uv: aqData.uv_index != null ? Math.round(Number(aqData.uv_index) * 10) / 10 : null,
        }
      : null;

  return {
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
}

function stripHtml(html) {
  return String(html || "").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
}

function isGoodPhotoUrl(u) {
  return (
    /\.(jpe?g|webp)(\?|$)/i.test(u) &&
    !/\.svg|logo|icon|flag|map|locator|emblem|seal|coat_of_arms|route|diagram/i.test(u)
  );
}

async function handleWikiSummary(title) {
  const data = await fetchJson(`https://zh.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`);
  const rawThumb = data.thumbnail?.source || "";
  const validThumb = isGoodPhotoUrl(rawThumb) ? rawThumb : "";
  return {
    ok: true,
    title: data.title || title,
    extract: data.extract || "",
    thumbnail: validThumb ? `/api/wiki/image?url=${encodeURIComponent(validThumb)}` : "",
    pageUrl: data.content_urls?.desktop?.page || `https://zh.wikipedia.org/wiki/${encodeURIComponent(title)}`,
    source: "中文维基百科（边缘加速）",
  };
}

async function handleWikiPhoto(wikiTitle, query, label) {
  if (wikiTitle) {
    try {
      const summary = await fetchJson(
        `https://zh.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(wikiTitle)}`
      );
      const orig = summary?.originalimage?.source || "";
      const thumb = summary?.thumbnail?.source || "";
      const candidate = orig || thumb;
      if (isGoodPhotoUrl(candidate)) {
        const useThumb = thumb || orig;
        const useOrig = orig || thumb;
        return {
          ok: true,
          photo: {
            label: label || wikiTitle,
            url: `/api/wiki/image?url=${encodeURIComponent(useThumb)}`,
            fullUrl: `/api/wiki/image?url=${encodeURIComponent(useOrig)}`,
            credit: "Wikimedia / Wikipedia 实景",
            sourceUrl: summary.content_urls?.desktop?.page || "",
            provider: "Wikimedia",
          },
        };
      }
    } catch {
      // fall through to Commons search
    }
  }

  const commonsUrl =
    "https://commons.wikimedia.org/w/api.php?action=query&generator=search" +
    "&gsrnamespace=6&gsrlimit=6&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=960" +
    "&format=json&gsrsearch=" +
    encodeURIComponent(query || label || wikiTitle);
  const data = await fetchJson(commonsUrl);
  const pages = Object.values(data?.query?.pages || {});
  const valid = pages.find((p) => {
    const info = p?.imageinfo?.[0];
    const orig = info?.url || "";
    return isGoodPhotoUrl(`${p.title || ""} ${orig}`);
  });
  if (!valid) return { ok: true, photo: null };
  const info = valid.imageinfo[0];
  const artist = stripHtml(info.extmetadata?.Artist?.value) || "Wikimedia Contributor";
  const license = stripHtml(info.extmetadata?.LicenseShortName?.value) || "CC";
  const thumb = info.thumburl || info.url;
  const full = info.url || thumb;
  return {
    ok: true,
    photo: {
      label: label || query || wikiTitle,
      url: `/api/wiki/image?url=${encodeURIComponent(thumb)}`,
      fullUrl: `/api/wiki/image?url=${encodeURIComponent(full)}`,
      credit: `${artist.slice(0, 36)} (${license})`,
      sourceUrl: info.descriptionurl || "",
      provider: "Wikimedia Commons",
    },
  };
}

async function handleFx(base = "HKD", target = "CNY") {
  base = base.toUpperCase();
  target = target.toUpperCase();
  try {
    const data = await fetchJson(`https://open.er-api.com/v6/latest/${encodeURIComponent(base)}`);
    const rate = data?.rates?.[target];
    if (rate) {
      return {
        ok: true,
        base,
        target,
        rate: Math.round(rate * 10000) / 10000,
        inverseRate: Math.round((1 / rate) * 10000) / 10000,
        updatedAt: data.time_last_update_utc || "",
        provider: "ExchangeRate-API",
      };
    }
  } catch {
    // fallback below
  }

  const fbBase = base === "MOP" ? "HKD" : base;
  const data = await fetchJson(
    `https://api.frankfurter.app/latest?from=${encodeURIComponent(fbBase)}&to=${encodeURIComponent(target)}`
  );
  const rawRate = Number(data?.rates?.[target]);
  const rate = base === "MOP" ? rawRate / 1.03 : rawRate;
  return {
    ok: true,
    base,
    target,
    rate: Math.round(rate * 10000) / 10000,
    inverseRate: Math.round((1 / rate) * 10000) / 10000,
    updatedAt: data.date || "",
    provider: "欧洲央行牌价",
  };
}

async function handleAmapPoi(keyword, city, key) {
  if (!key) return { ok: false, error: "missing_key", message: "未配置高德地图 API Key" };
  const url =
    `https://restapi.amap.com/v3/place/text?key=${encodeURIComponent(key)}` +
    `&keywords=${encodeURIComponent(keyword)}&city=${encodeURIComponent(city || "")}&extensions=all&offset=1&page=1`;
  const data = await fetchJson(url);
  if (data.status !== "1") return { ok: false, error: "api_error", message: data.info || "高德接口异常" };
  const poi = (data.pois || [])[0];
  if (!poi) return { ok: true, poi: null };
  const biz = poi.biz_ext || {};
  return {
    ok: true,
    provider: "高德地图 POI",
    poi: {
      name: poi.name || "",
      address: typeof poi.address === "string" ? poi.address : "",
      rating: typeof biz.rating === "string" ? biz.rating : "",
      cost: typeof biz.cost === "string" ? biz.cost : "",
      openTime: typeof biz.open_time === "string" ? biz.open_time : "",
      tel: typeof poi.tel === "string" ? poi.tel : "",
      location: poi.location || "",
      photos: (poi.photos || [])
        .map((p) => (typeof p?.url === "string" ? p.url.replace(/^http:\/\//i, "https://") : ""))
        .filter(Boolean)
        .slice(0, 3),
    },
  };
}

async function handleGoogleReviews(query, key, lang = "zh-CN") {
  if (!key) return { ok: false, error: "missing_key", message: "未配置 Google Places API Key" };
  const data = await fetchJson("https://places.googleapis.com/v1/places:searchText", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": key,
      "X-Goog-FieldMask":
        "places.displayName,places.rating,places.userRatingCount,places.formattedAddress,places.googleMapsUri,places.reviews,places.photos",
    },
    body: JSON.stringify({ textQuery: query, languageCode: lang, maxResultCount: 1 }),
  });
  const place = (data.places || [])[0];
  if (!place) return { ok: true, place: null, reviews: [], photos: [] };
  const placeName = place.displayName?.text || query;
  const reviews = (place.reviews || [])
    .slice(0, 4)
    .map((r) => {
      const text = (r.text?.text || r.originalText?.text || "").trim();
      if (!text) return null;
      return {
        platform: "Google Maps 实时",
        author: r.authorAttribution?.displayName || "Google 游客",
        rating: r.rating || place.rating || 4.5,
        date: r.relativePublishTimeDescription || "近期评价",
        topic: "实时原声点评",
        target: placeName,
        quote: text,
        sourceLabel: `Google Places API 实时拉取（总评分 ${place.rating || "-"}/5 · ${place.userRatingCount || ""} 条评价）`,
        sourceUrl: place.googleMapsUri || "",
        isLive: true,
      };
    })
    .filter(Boolean);

  const photos = (place.photos || []).slice(0, 3).map((p) => ({
    label: placeName,
    url: `/api/google/photo?name=${encodeURIComponent(p.name)}`,
    fullUrl: `/api/google/photo?name=${encodeURIComponent(p.name)}&maxWidth=1400`,
    credit: `Google Maps · ${p.authorAttributions?.[0]?.displayName || "Google Contributor"}`,
    sourceUrl: place.googleMapsUri || "",
    provider: "Google Places",
  }));

  return {
    ok: true,
    provider: "Google Places API",
    place: {
      name: placeName,
      rating: place.rating,
      userRatingCount: place.userRatingCount,
      address: place.formattedAddress || "",
      url: place.googleMapsUri || "",
    },
    reviews,
    photos,
  };
}

async function handleTripadvisorReviews(query, key) {
  if (!key) return { ok: false, error: "missing_key", message: "未配置 TripAdvisor API Key" };
  const sData = await fetchJson(
    `https://api.content.tripadvisor.com/api/v1/location/search?key=${encodeURIComponent(key)}&searchQuery=${encodeURIComponent(query)}&language=zh_CN`
  );
  const loc = (sData.data || [])[0];
  if (!loc) return { ok: true, reviews: [], photos: [] };
  const locId = loc.location_id;
  const locName = loc.name || query;

  const rData = await fetchJson(
    `https://api.content.tripadvisor.com/api/v1/location/${encodeURIComponent(locId)}/reviews?key=${encodeURIComponent(key)}&language=zh_CN&limit=3`
  );
  const reviews = (rData.data || [])
    .map((r) => {
      const quote = (r.text || "").trim();
      if (!quote) return null;
      return {
        platform: "TripAdvisor 实时",
        author: r.user?.username || "TripAdvisor 旅客",
        rating: r.rating || 4.5,
        date: (r.published_date || "").slice(0, 10) || "近期评价",
        topic: r.title || "全球旅客实评",
        target: locName,
        quote,
        sourceLabel: "TripAdvisor Content API 实时拉取",
        sourceUrl: r.url || "",
        isLive: true,
      };
    })
    .filter(Boolean);

  let photos = [];
  try {
    const pData = await fetchJson(
      `https://api.content.tripadvisor.com/api/v1/location/${encodeURIComponent(locId)}/photos?key=${encodeURIComponent(key)}&language=zh_CN&limit=3`
    );
    photos = (pData.data || [])
      .map((p) => {
        const imgUrl = p.images?.large?.url || p.images?.original?.url;
        if (!imgUrl) return null;
        return {
          label: p.caption || locName,
          url: imgUrl,
          fullUrl: imgUrl,
          credit: `TripAdvisor · ${p.user?.username || "Traveler"}`,
          sourceUrl: "",
          provider: "TripAdvisor",
        };
      })
      .filter(Boolean);
  } catch {
    // ignore photo fetch failure
  }

  return { ok: true, provider: "TripAdvisor API", reviews, photos };
}

export async function onRequest(context) {
  const { request, env } = context;
  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers":
          "Content-Type, X-Amap-Key, X-Google-Places-Key, X-Tripadvisor-Key, X-Unsplash-Key, X-Pexels-Key",
      },
    });
  }

  const url = new URL(request.url);
  const subPath = url.pathname.replace(/^\/api\/?/, "");
  const q = url.searchParams;

  // Optional Cloudflare KV short-link storage for shared itineraries (/api/trips)
  if (subPath === "trips") {
    const kv = env?.YUYOUJI_TRIPS_KV;
    if (!kv) {
      return jsonResp({ ok: false, error: "kv_unbound", message: "未绑定 YUYOUJI_TRIPS_KV，已自动使用免存储短链分享" }, 200);
    }
    if (request.method === "POST") {
      try {
        const body = await request.json();
        const raw = JSON.stringify(body || {});
        if (raw.length > 32768) return jsonResp({ ok: false, message: "行程数据超出限制" }, 413);
        const bytes = new Uint8Array(6);
        crypto.getRandomValues(bytes);
        const id = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
        await kv.put(`trip:${id}`, raw, { expirationTtl: 60 * 60 * 24 * 180 });
        return jsonResp({ ok: true, id, url: `${url.origin}/#trip-id/${id}` }, 200);
      } catch (err) {
        return jsonResp({ ok: false, message: `保存失败：${err.message}` }, 400);
      }
    }
    if (request.method === "GET") {
      const id = (q.get("id") || "").replace(/[^a-f0-9]/gi, "");
      if (!id) return jsonResp({ ok: false, message: "Missing id" }, 400);
      const data = await kv.get(`trip:${id}`);
      if (!data) return jsonResp({ ok: false, message: "未找到或已过期" }, 404);
      return jsonResp({ ok: true, id, trip: JSON.parse(data) }, 200, 300);
    }
    return jsonResp({ ok: false, message: "Unsupported method" }, 405);
  }

  if (request.method !== "GET") {
    return jsonResp({ ok: false, message: "Cloud proxy only supports GET" }, 405);
  }

  async function readStaticJson(assetPath) {
    if (!env?.ASSETS?.fetch) return null;
    const assetUrl = new URL(assetPath, url.origin);
    const res = await env.ASSETS.fetch(new Request(assetUrl.toString()));
    if (!res.ok) return null;
    return await res.json();
  }

  try {
    if (subPath === "status") {
      return jsonResp({
        ok: true,
        mode: "cloud-serverless",
        server: "Cloudflare Pages Functions",
        domain: url.hostname,
        endpoints: [
          "/api/status",
          "/api/guides",
          "/api/guides/{cityId}",
          "/api/foods",
          "/api/landmarks",
          "/api/weather?lat=22.3193&lng=114.1694",
          "/api/fx?base=HKD&target=CNY",
          "/api/ping?provider=open-meteo",
        ],
        configuredOnServer: {
          amapKey: Boolean(env?.AMAP_API_KEY),
          googlePlacesKey: Boolean(env?.GOOGLE_PLACES_API_KEY),
          tripadvisorKey: Boolean(env?.TRIPADVISOR_API_KEY),
          unsplashKey: Boolean(env?.UNSPLASH_ACCESS_KEY),
          pexelsKey: Boolean(env?.PEXELS_API_KEY),
        },
      });
    }

    if (subPath === "guides") {
      const manifest = await readStaticJson("/data/manifest.json");
      if (!manifest) return jsonResp({ ok: false, message: "Manifest unavailable" }, 500);
      return jsonResp({ ok: true, ...manifest }, 200, 300);
    }

    if (subPath.startsWith("guides/")) {
      const cityId = subPath.slice("guides/".length).replace(/[^a-z0-9-]/gi, "");
      if (!cityId) return jsonResp({ ok: false, message: "Invalid city id" }, 400);
      const guide = await readStaticJson(`/data/guides/${cityId}.json`);
      if (!guide) return jsonResp({ ok: false, message: `Guide not found: ${cityId}` }, 404);
      return jsonResp({ ok: true, guide }, 200, 300);
    }

    if (subPath === "foods") {
      const payload = await readStaticJson("/data/foods.json");
      if (!payload) return jsonResp({ ok: false, message: "Foods index unavailable" }, 500);
      const cityFilter = (q.get("city") || "").trim().toLowerCase();
      const items = cityFilter
        ? (payload.items || []).filter((x) => x.cityId === cityFilter || x.cityName === cityFilter)
        : payload.items || [];
      return jsonResp({ ok: true, count: items.length, builtAt: payload.builtAt, items }, 200, 300);
    }

    if (subPath === "landmarks") {
      const payload = await readStaticJson("/data/landmarks.json");
      if (!payload) return jsonResp({ ok: false, message: "Landmarks index unavailable" }, 500);
      const cityFilter = (q.get("city") || "").trim().toLowerCase();
      const items = cityFilter
        ? (payload.items || []).filter((x) => x.cityId === cityFilter || x.cityName === cityFilter)
        : payload.items || [];
      return jsonResp({ ok: true, count: items.length, builtAt: payload.builtAt, items }, 200, 300);
    }

    if (subPath === "weather") {
      const lat = q.get("lat");
      const lng = q.get("lng");
      if (!lat || !lng) return jsonResp({ ok: false, message: "Missing lat/lng" }, 400);
      return jsonResp(await handleWeather(lat, lng), 200, 600);
    }

    if (subPath === "fx") {
      return jsonResp(await handleFx(q.get("base") || "HKD", q.get("target") || "CNY"), 200, 1800);
    }

    if (subPath === "wiki/summary") {
      const title = q.get("title") || "";
      if (!title) return jsonResp({ ok: false, message: "Missing title" }, 400);
      return jsonResp(await handleWikiSummary(title), 200, 3600);
    }

    if (subPath === "wiki/photo") {
      return jsonResp(
        await handleWikiPhoto(q.get("wikiTitle") || "", q.get("query") || "", q.get("label") || ""),
        200,
        3600
      );
    }

    if (subPath === "wiki/image") {
      const targetUrl = q.get("url") || "";
      let parsed = null;
      try {
        parsed = new URL(targetUrl);
      } catch {
        parsed = null;
      }
      const allowedHosts = new Set(["upload.wikimedia.org", "thumb.wikimedia.org"]);
      if (!parsed || parsed.protocol !== "https:" || !allowedHosts.has(parsed.hostname)) {
        return new Response("Only Wikimedia image hosts are allowed", { status: 400 });
      }
      const upstream = await fetch(targetUrl, {
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "image/webp,image/jpeg,image/png,image/*;q=0.8",
        },
        cf: { cacheEverything: true, cacheTtl: 604800 },
      });
      if (!upstream.ok) {
        return new Response("Upstream image unavailable", { status: 502 });
      }
      return new Response(upstream.body, {
        status: 200,
        headers: {
          "Content-Type": upstream.headers.get("Content-Type") || "image/jpeg",
          "Cache-Control": "public, max-age=604800",
          "Access-Control-Allow-Origin": "*",
        },
      });
    }

    if (subPath === "amap/poi") {
      const key = resolveKey(request, env, "X-Amap-Key", "AMAP_API_KEY");
      return jsonResp(await handleAmapPoi(q.get("keyword") || "", q.get("city") || "", key), 200, 300);
    }

    if (subPath === "google/reviews") {
      const key = resolveKey(request, env, "X-Google-Places-Key", "GOOGLE_PLACES_API_KEY");
      return jsonResp(await handleGoogleReviews(q.get("query") || "", key, q.get("lang") || "zh-CN"), 200, 600);
    }

    if (subPath === "google/photo") {
      const name = q.get("name") || "";
      const maxW = q.get("maxWidth") || "960";
      const key = resolveKey(request, env, "X-Google-Places-Key", "GOOGLE_PLACES_API_KEY");
      if (!key || !name.startsWith("places/")) {
        return new Response("Invalid photo request", { status: 400 });
      }
      const upstream = await fetch(
        `https://places.googleapis.com/v1/${name}/media?maxWidthPx=${encodeURIComponent(maxW)}&key=${encodeURIComponent(key)}`
      );
      return new Response(upstream.body, {
        status: upstream.status,
        headers: {
          "Content-Type": upstream.headers.get("Content-Type") || "image/jpeg",
          "Cache-Control": "public, max-age=86400",
        },
      });
    }

    if (subPath === "tripadvisor/reviews") {
      const key = resolveKey(request, env, "X-Tripadvisor-Key", "TRIPADVISOR_API_KEY");
      return jsonResp(await handleTripadvisorReviews(q.get("query") || "", key), 200, 600);
    }

    if (subPath === "unsplash") {
      const key = resolveKey(request, env, "X-Unsplash-Key", "UNSPLASH_ACCESS_KEY");
      if (!key) return jsonResp({ ok: false, error: "missing_key", photos: [] });
      const query = q.get("query") || "China travel";
      const count = q.get("count") || "4";
      const data = await fetchJson(
        `https://api.unsplash.com/search/photos?query=${encodeURIComponent(query)}&per_page=${encodeURIComponent(count)}&orientation=landscape`,
        { headers: { Authorization: `Client-ID ${key}` } }
      );
      const photos = (data.results || []).map((item) => ({
        label: item.alt_description || query,
        url: item.urls?.regular || "",
        fullUrl: item.urls?.full || "",
        credit: `Photo by ${item.user?.name || "Unsplash"}`,
        sourceUrl: item.links?.html || "https://unsplash.com",
        provider: "Unsplash",
      }));
      return jsonResp({ ok: true, photos }, 200, 600);
    }

    if (subPath === "pexels") {
      const key = resolveKey(request, env, "X-Pexels-Key", "PEXELS_API_KEY");
      if (!key) return jsonResp({ ok: false, error: "missing_key", photos: [] });
      const query = q.get("query") || "China travel";
      const count = q.get("count") || "4";
      const data = await fetchJson(
        `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&per_page=${encodeURIComponent(count)}&orientation=landscape`,
        { headers: { Authorization: key } }
      );
      const photos = (data.photos || []).map((item) => ({
        label: item.alt || query,
        url: item.src?.large || "",
        fullUrl: item.src?.original || "",
        credit: `Photo by ${item.photographer || "Pexels"}`,
        sourceUrl: item.url || "https://www.pexels.com",
        provider: "Pexels",
      }));
      return jsonResp({ ok: true, photos }, 200, 600);
    }

    if (subPath === "ping") {
      const provider = q.get("provider") || "";
      const t0 = Date.now();
      let ok = false;
      let message = "未知数据源";
      if (provider === "open-meteo") {
        const res = await handleWeather("22.3193", "114.1694");
        ok = Boolean(res.ok);
        message = `香港实时 ${res.current.temp}°C ${res.current.label}`;
      } else if (provider === "fx") {
        const res = await handleFx("HKD", "CNY");
        ok = Boolean(res.ok);
        message = `1 HKD ≈ ¥${res.rate} CNY`;
      } else if (provider === "wiki") {
        const d = await fetchJson("https://zh.wikipedia.org/api/rest_v1/page/summary/%E9%A6%99%E6%B8%AF");
        ok = Boolean(d.extract);
        message = "中文维基百科连通正常";
      } else if (provider === "amap") {
        const res = await handleAmapPoi("大馆", "香港", resolveKey(request, env, "X-Amap-Key", "AMAP_API_KEY"));
        ok = Boolean(res.ok && res.poi);
        message = ok ? `命中 POI：${res.poi.name}` : res.message || "未配置 Key";
      } else if (provider === "google") {
        const res = await handleGoogleReviews(
          "Tai Kwun Hong Kong",
          resolveKey(request, env, "X-Google-Places-Key", "GOOGLE_PLACES_API_KEY")
        );
        ok = Boolean(res.ok && res.place);
        message = ok ? `命中地点：${res.place.name}（${res.reviews.length} 条实评）` : res.message || "未配置 Key";
      } else if (provider === "tripadvisor") {
        const res = await handleTripadvisorReviews(
          "Victoria Peak Hong Kong",
          resolveKey(request, env, "X-Tripadvisor-Key", "TRIPADVISOR_API_KEY")
        );
        ok = Boolean(res.ok && (res.reviews.length || res.photos.length));
        message = ok ? `拉取到 ${res.reviews.length} 条猫途鹰实评` : res.message || "未配置 Key";
      } else if (provider === "unsplash") {
        const key = resolveKey(request, env, "X-Unsplash-Key", "UNSPLASH_ACCESS_KEY");
        if (!key) message = "未配置 Unsplash Access Key";
        else {
          const d = await fetchJson("https://api.unsplash.com/search/photos?query=Hong+Kong&per_page=1", {
            headers: { Authorization: `Client-ID ${key}` },
          });
          ok = Boolean(d.results?.length);
          message = ok ? "Unsplash 图库连通正常" : "无返回结果";
        }
      } else if (provider === "pexels") {
        const key = resolveKey(request, env, "X-Pexels-Key", "PEXELS_API_KEY");
        if (!key) message = "未配置 Pexels API Key";
        else {
          const d = await fetchJson("https://api.pexels.com/v1/search?query=Hong+Kong&per_page=1", {
            headers: { Authorization: key },
          });
          ok = Boolean(d.photos?.length);
          message = ok ? "Pexels 图库连通正常" : "无返回结果";
        }
      }
      return jsonResp({ ok, provider, latencyMs: Date.now() - t0, message });
    }

    return jsonResp({ ok: false, message: "Unknown API endpoint" }, 404);
  } catch (err) {
    return jsonResp({ ok: false, error: "upstream_error", message: `请求失败：${err.message}` }, 200);
  }
}
