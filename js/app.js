/**
 * 瑜游记 YuYouJi — 主应用（Subframe 商业版首页/详情/框架 + Google Stitch 方案 B 决策台）
 * - 零横向溢出自适应排版 + 宣纸暖白商业视觉
 * - 城市详情页恢复清爽 Tab 切换 + 统一图文详情弹窗 #placeDetailModal
 * - 完整保留 Open-Meteo 实时天气/AQI、港澳实时汇率、维基百科档案、高德 POI、互动路线地图、行程单互通
 */

(function () {
  const BOOKMARK_KEY = "shanhai_travel_bookmarks_v1";
  const NOTES_KEY = "shanhai_travel_notes_v1";
  const PLAN_STATE_KEY = "yuyouji_trip_plans_v1";
  const OFFLINE_PACKS_KEY = "yuyouji_offline_packs_v1";
  const CITY_PACK_CACHE = "yuyouji-city-packs-v1";
  const WALKS_URL = "https://walks.yuyouji.app/";
  const IS_NATIVE_SHELL = Boolean(window.Capacitor?.isNativePlatform?.() || window.SHANHAI_MOBILE_CONFIG);
  const CAN_USE_CITY_PATH = /^https?:$/i.test(window.location.protocol) && !IS_NATIVE_SHELL;

  const SEASONAL_COLLECTIONS = [
    {
      id: "warm-coast",
      kicker: "冬春暖阳 · 18–24°C",
      title: "避寒海岸与骑楼烟火",
      desc: "避开寒潮，在闽粤港澳的海风、早茶与老骑楼街巷里过一个温润假期。",
      seasons: ["winter", "spring"],
      daySlots: ["morning", "midday", "sunset"],
      matchRegex: /骑楼|海岛|避寒|早茶|闽南|粤|暖冬|岭南/,
      cityIds: ["hong-kong", "macau", "quanzhou", "xiamen", "chaozhou", "shunde", "guangzhou", "kaiping", "beihai-weizhou", "fuzhou"],
      coverCity: "quanzhou",
    },
    {
      id: "north-snow",
      kicker: "凛冬限定 · 冰雪盛景",
      title: "北国冰雪与热腾锅物",
      desc: "封冻江面、欧陆雪顶建筑与铜锅涮肉铁锅炖，奔赴一年一度的北方冬日。",
      seasons: ["winter"],
      daySlots: ["sunset", "night", "midday"],
      matchRegex: /冰雪|雾凇|雪乡|哈尔滨|延吉|阿勒泰|冬日|滑雪/,
      cityIds: ["harbin", "yanji", "beijing", "dalian", "qingdao", "shenyang", "altay", "hulunbuir"],
      coverCity: "harbin",
    },
    {
      id: "heritage-lantern",
      kicker: "人文年味 · 古城夜游",
      title: "非遗古城与街巷灯影",
      desc: "城墙灯彩、水乡摇橹与徽州古村，寻访中国最具传统生活肌理的千年街区。",
      seasons: ["winter", "autumn", "spring"],
      daySlots: ["sunset", "night"],
      matchRegex: /古城|古镇|非遗|灯|徽州|水乡|城墙|牌坊/,
      cityIds: ["suzhou", "xian", "hongcun", "luoyang", "pingyao", "nanjing", "yangzhou", "chengdu", "fenghuang", "wuyuan"],
      coverCity: "hongcun",
    },
    {
      id: "night-foodie",
      kicker: "市井烟火 · 寻味中国",
      title: "深夜食堂与美食重镇",
      desc: "从清晨头汤面、午间老菜馆一路吃到灯火通明的夜市大排档与糖水铺。",
      seasons: ["winter", "summer", "autumn", "spring"],
      daySlots: ["night", "sunset", "morning"],
      matchRegex: /夜市|火锅|早茶|美食之都|小吃|烤肉|宵夜|老字号/,
      cityIds: ["shunde", "chaozhou", "chengdu", "chongqing", "changsha", "guangzhou", "wuhan", "yanji", "quanzhou", "xian"],
      coverCity: "shunde",
    },
    {
      id: "jiangnan-garden",
      kicker: "烟雨江南 · 园林花事",
      title: "江南水乡与古典园林",
      desc: "粉墙黛瓦、漏窗借景与评弹摇橹声，把江南的四季风物装进慢步行程。",
      seasons: ["spring", "autumn"],
      daySlots: ["morning", "midday"],
      matchRegex: /江南|园林|水乡|西湖|评弹|运河|乌篷/,
      cityIds: ["suzhou", "hangzhou", "yangzhou", "nanjing", "shanghai", "hongcun", "shaoxing", "wuyuan", "ningbo"],
      coverCity: "suzhou",
    },
    {
      id: "frontier-epic",
      kicker: "大漠雪域 · 壮游山河",
      title: "丝路石窟与边疆秘境",
      desc: "跨过河西走廊、雪域高原与喀斯特边关，感受最具震撼力的人文与地貌尺度。",
      seasons: ["summer", "autumn"],
      daySlots: ["midday", "sunset"],
      matchRegex: /丝路|石窟|雪域|高原|喀斯特|边关|草原|大漠|跨国瀑布/,
      cityIds: ["dunhuang", "kashgar", "lhasa", "datong", "xian", "altay", "ili", "gannan", "chongzuo", "tengchong"],
      coverCity: "dunhuang",
    },
    {
      id: "coastal-breeze",
      kicker: "海风灯塔 · 环海慢行",
      title: "蔚蓝海岸与海岛落日",
      desc: "老洋房山城、跨海步道与暮色渡轮，顺着海风度过松弛感拉满的沿海假期。",
      seasons: ["summer", "spring", "autumn"],
      daySlots: ["sunset", "midday"],
      matchRegex: /海滨|海岛|海风|维港|环岛|沙滩|灯塔|海岸/,
      cityIds: ["xiamen", "qingdao", "dalian", "hong-kong", "quanzhou", "weihai", "beihai-weizhou", "zhangzhou"],
      coverCity: "xiamen",
    },
    {
      id: "craft-architecture",
      kicker: "古建器物 · 博物寻踪",
      title: "千年古建与手作匠心",
      desc: "飞檐斗拱、博物馆国宝与窑火陶瓷，适合带上一双慢走鞋静心细看。",
      seasons: ["autumn", "winter", "spring", "summer"],
      daySlots: ["morning", "midday"],
      matchRegex: /博物|古建|陶瓷|木构|故宫|寺|石刻|窑/,
      cityIds: ["beijing", "jingdezhen", "datong", "luoyang", "pingyao", "xian", "suzhou", "chengdu", "shaoxing"],
      coverCity: "jingdezhen",
    },
  ];

  const TRIP_PREF_OPTIONS = [
    { id: "standard", label: "均衡经典" },
    { id: "easy", label: "轻松少爬坡" },
    { id: "rainy", label: "雨天室内" },
    { id: "foodie", label: "寻味优先" },
    { id: "photo", label: "摄影机位" },
  ];

  // Enforce clean porcelain light commercial theme (clear any legacy dark mode left on user devices)
  document.documentElement.removeAttribute("data-theme");
  try { localStorage.removeItem("yuyouji_theme_v1"); } catch {}

  const DATA = window.TRAVEL_ATLAS_DATA;
  if (!DATA || !DATA.manifest) {
    document.getElementById("mainContent").innerHTML =
      '<div class="subapp-shell"><div class="empty-state-com">数据未加载：请先运行 <code>python3 scripts/build_site.py</code> 生成 <code>data/bundle.js</code>。</div></div>';
    return;
  }

  const manifest = DATA.manifest;
  const guides = DATA.guides || {};
  let activeRouteMapCtrl = null;
  let homeTimers = [];
  let homePausedZones = new Set();

  function cleanupHomeTimers() {
    homeTimers.forEach((id) => clearInterval(id));
    homeTimers = [];
    homePausedZones.clear();
  }

  function registerHomeTimer(fn, ms, zoneKey) {
    const prefersReduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (prefersReduced) return;
    const id = setInterval(() => {
      if (state.view !== "home") return;
      if (document.hidden) return;
      if (zoneKey && homePausedZones.has(zoneKey)) return;
      if (document.activeElement?.id === "homeSearchInput") return;
      fn();
    }, ms);
    homeTimers.push(id);
  }

  function bindPauseZone(el, zoneKey) {
    if (!el || !zoneKey) return;
    el.addEventListener("mouseenter", () => homePausedZones.add(zoneKey));
    el.addEventListener("mouseleave", () => homePausedZones.delete(zoneKey));
    el.addEventListener("touchstart", () => homePausedZones.add(zoneKey), { passive: true });
    el.addEventListener("touchend", () => setTimeout(() => homePausedZones.delete(zoneKey), 2500), { passive: true });
  }

  const CITY_SUBDOMAIN_MAP = {
    hk: "hong-kong",
    hongkong: "hong-kong",
    xian: "xian",
    macau: "macau",
    chengdu: "chengdu",
    beijing: "beijing",
    shanghai: "shanghai",
    hangzhou: "hangzhou",
    guangzhou: "guangzhou",
    chongqing: "chongqing",
    dali: "dali",
    lhasa: "lhasa",
  };

  const TRAVELER_OPTIONS = [
    { id: "1", label: "1 位独行", mult: 1 },
    { id: "2", label: "2 位成人", mult: 2 },
    { id: "3-4", label: "3–4 人结伴", mult: 3.5 },
    { id: "family", label: "亲子家庭", mult: 3 },
  ];

  // Minimal monochrome linear SVG icons (zero colorful emojis)
  const SVG_CAMERA = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>';
  const SVG_UTENSILS = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 11h16a8 8 0 0 1-16 0Z"/><path d="M8 7c0-1.5 1-2 1-3M12 7c0-1.5 1-2 1-3M16 7c0-1.5 1-2 1-3"/></svg>';
  const SVG_ALERT = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>';
  const SVG_SUN = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>';
  const SVG_SHARE = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg>';
  const SVG_NAV = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="3 11 22 2 13 21 11 13 3 11"/></svg>';
  const SVG_MAP_PIN = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>';
  const SVG_DOWNLOAD = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>';
  const SVG_CHEV_L = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg>';
  const SVG_CHEV_R = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg>';
  const SVG_SHUFFLE = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>';

  function defaultNextSaturday() {
    const d = new Date();
    const diff = (6 - d.getDay() + 7) % 7 || 7;
    d.setDate(d.getDate() + diff);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function cleanupGuideWidgets() {
    if (activeRouteMapCtrl) {
      try { activeRouteMapCtrl.destroy(); } catch {}
      activeRouteMapCtrl = null;
    }
  }

  const BOOT_INITIAL_CITY = window.YUYOUJI_INITIAL_CITY || null;
  if (window.YUYOUJI_INITIAL_CITY) {
    try { window.YUYOUJI_INITIAL_CITY = null; } catch {}
  }

  function b64UrlEncodeUtf8(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = "";
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function b64UrlDecodeUtf8(token) {
    const padded = token.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((token.length + 3) % 4);
    const bin = atob(padded);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  function encodeSharedTrip(cityId, plan) {
    const g = guides[cityId];
    if (!g || !plan?.days) return "";
    const lms = g.landmarks?.items || [];
    const foods = g.foods?.items || [];
    const routes = g.itineraries?.routes || [];
    const dayKeys = Object.keys(plan.days).sort((a, b) => Number(a) - Number(b));
    const encodedDays = {};
    dayKeys.forEach((dk) => {
      encodedDays[dk] = (plan.days[dk] || []).map((st) => {
        const cleanP = shortPlaceName(st.place);
        const lmIdx = lms.findIndex((x) => shortPlaceName(x.name) === cleanP || x.name === st.place);
        if (lmIdx >= 0) return ["L", lmIdx, st.time || ""];
        const fdIdx = foods.findIndex((x) => shortPlaceName(x.name) === cleanP || x.name === st.place);
        if (fdIdx >= 0) return ["F", fdIdx, st.time || ""];
        for (let ri = 0; ri < routes.length; ri++) {
          const si = (routes[ri].stops || []).findIndex((x) => shortPlaceName(x.place) === cleanP || x.place === st.place);
          if (si >= 0) return ["R", ri, si, st.time || ""];
        }
        return ["C", cleanP.slice(0, 28), st.time || "", cleanEditorialText(st.note || "").slice(0, 40)];
      });
    });
    const payload = {
      v: 1,
      c: cityId,
      d: plan.startDate || "",
      t: plan.travelersLabel || "",
      m: plan.travelers || 2,
      p: plan.preference || "standard",
      e: plan.estimatedCost || 0,
      s: encodedDays,
    };
    try {
      return b64UrlEncodeUtf8(JSON.stringify(payload));
    } catch {
      return "";
    }
  }

  function decodeSharedTrip(token) {
    try {
      const payload = JSON.parse(b64UrlDecodeUtf8(token));
      const cityId = payload?.c;
      const g = guides[cityId];
      if (!g || !payload?.s) return null;
      const lms = g.landmarks?.items || [];
      const foods = g.foods?.items || [];
      const routes = g.itineraries?.routes || [];
      const days = {};
      Object.entries(payload.s).forEach(([dk, arr]) => {
        if (!Array.isArray(arr)) return;
        const stops = [];
        arr.forEach((tup) => {
          if (!Array.isArray(tup)) return;
          if (tup[0] === "L" && lms[tup[1]]) {
            const lm = lms[tup[1]];
            stops.push({ time: tup[2] || "09:30", place: lm.name, note: shortLead(lm.district, 16), type: "景点" });
          } else if (tup[0] === "F" && foods[tup[1]]) {
            const fd = foods[tup[1]];
            stops.push({ time: tup[2] || "12:15", place: fd.name, note: `${shortPrice(fd.avgPrice)}${(fd.mustOrder || []).length ? ` · ${(fd.mustOrder || []).slice(0, 2).join("、")}` : ""}`, type: "老店" });
          } else if (tup[0] === "R" && routes[tup[1]]?.stops?.[tup[2]]) {
            const rs = routes[tup[1]].stops[tup[2]];
            stops.push({ time: tup[3] || rs.time || "09:00", place: rs.place, note: cleanEditorialText(rs.detail || "").slice(0, 56), type: "路线推荐" });
          } else if (tup[0] === "C" && tup[1]) {
            stops.push({ time: tup[2] || "", place: String(tup[1]), note: String(tup[3] || ""), type: "自定义" });
          }
        });
        if (stops.length) days[dk] = stops;
      });
      if (!Object.keys(days).length) return null;
      const prefObj = TRIP_PREF_OPTIONS.find((o) => o.id === payload.p) || TRIP_PREF_OPTIONS[0];
      return {
        cityId,
        plan: {
          numDays: Object.keys(days).length,
          startDate: payload.d || defaultNextSaturday(),
          travelersLabel: payload.t || "2 位成人",
          travelers: Number(payload.m) || 2,
          preference: prefObj.id,
          preferenceLabel: prefObj.label,
          estimatedCost: Number(payload.e) || 0,
          days,
        },
      };
    } catch {
      return null;
    }
  }

  function detectInitialRoute(useBootCity) {
    const host = window.location.hostname.toLowerCase();
    const sub = host.endsWith(".yuyouji.app") ? host.slice(0, -".yuyouji.app".length) : "";
    const path = window.location.pathname.replace(/\/+$/, "");
    const params = new URLSearchParams(window.location.search);
    const siteParam = (params.get("site") || "").toLowerCase();
    const hash = decodeURIComponent((window.location.hash || "").replace(/^#/, ""));

    if (hash.startsWith("trip/")) {
      const decoded = decodeSharedTrip(hash.slice(5));
      if (decoded) {
        return { view: "guide", cityId: decoded.cityId, citySubdomain: null, sharedTrip: decoded };
      }
    }
    if (sub === "map" || path === "/map" || siteParam === "map" || hash === "map") return { view: "map", cityId: null, citySubdomain: null };
    if (sub === "food" || path === "/food" || siteParam === "food" || hash === "food") return { view: "food", cityId: null, citySubdomain: null };
    if (sub === "plan" || path === "/plan" || siteParam === "plan" || hash === "plan") return { view: "plan", cityId: null, citySubdomain: null };
    if (sub === "api" || path === "/api-docs" || siteParam === "api" || hash === "api") return { view: "api", cityId: null, citySubdomain: null };
    if (hash === "workbench") return { view: "workbench", cityId: null, citySubdomain: null };
    if (hash === "routes") return { view: "routes", cityId: null, citySubdomain: null };
    if (hash === "overview") return { view: "overview", cityId: null, citySubdomain: null };
    if (hash === "bookmarks") return { view: "bookmarks", cityId: null, citySubdomain: null };
    if (hash === "home") return { view: "home", cityId: null, citySubdomain: null };
    if (hash.startsWith("city/")) {
      const cid = hash.slice(5).replace(/\/+$/, "");
      if (manifest.destinations.some((d) => d.id === cid)) return { view: "guide", cityId: cid, citySubdomain: null };
    }
    if (hash && manifest.destinations.some((d) => d.id === hash)) return { view: "guide", cityId: hash, citySubdomain: null };
    if (sub && CITY_SUBDOMAIN_MAP[sub]) return { view: "guide", cityId: CITY_SUBDOMAIN_MAP[sub], citySubdomain: `${sub}.yuyouji.app` };
    const cityPathMatch = path.match(/^\/city\/([^/]+)$/i);
    if (cityPathMatch) {
      const cid = decodeURIComponent(cityPathMatch[1]);
      if (manifest.destinations.some((d) => d.id === cid)) return { view: "guide", cityId: cid, citySubdomain: null };
    }
    if (useBootCity && BOOT_INITIAL_CITY && manifest.destinations.some((d) => d.id === BOOT_INITIAL_CITY)) {
      return { view: "guide", cityId: BOOT_INITIAL_CITY, citySubdomain: null };
    }
    const pathSlug = path.replace(/^\/+/, "").toLowerCase();
    if (pathSlug && CITY_SUBDOMAIN_MAP[pathSlug]) return { view: "guide", cityId: CITY_SUBDOMAIN_MAP[pathSlug], citySubdomain: null };
    return { view: "home", cityId: null, citySubdomain: null };
  }

  function pickInitialDestination() {
    const inProgress = manifest.destinations.find((d) => d.status === "in-progress");
    if (inProgress) return inProgress.id;
    const completed = manifest.destinations.find((d) => d.status === "completed");
    if (completed) return completed.id;
    return manifest.destinations[0]?.id || "suzhou";
  }

  const initialRoute = detectInitialRoute(true);

  const state = {
    view: initialRoute.view, // home | workbench | routes | guide | map | food | plan | api | overview | bookmarks
    selectedId: initialRoute.cityId || (guides.suzhou ? "suzhou" : pickInitialDestination()),
    citySubdomain: initialRoute.citySubdomain,
    regionFilter: "全部",
    statusFilter: "all",
    searchQuery: "",
    // Home (Subframe)
    homeSearch: "",
    homeIntent: "all",
    homeRegion: "全部",
    homeCollection: "",
    homeExpandedAll: false,
    homeHeroIdx: 0,
    homeTickerIdx: 0,
    homeDestPage: 0,
    homeRoutePage: 0,
    homeFoodPage: 0,
    // Workbench (Google Stitch)
    wbDays: "all",
    wbBudget: "all",
    wbRegion: "全部",
    wbSeason: "all",
    wbSelectedId: guides.suzhou ? "suzhou" : pickInitialDestination(),
    // Routes
    routeRegion: "全部",
    // Guide Detail (Subframe Tabbed Layout)
    cityTab: "spots", // spots | foods | routes | tips | reviews | culture
    showAllSpots: false,
    showAllFoods: false,
    reviewPlatform: "全部",
    tripStartDate: defaultNextSaturday(),
    tripTravelers: "2",
    tripPreference: "standard",
    sharedTripBanner: initialRoute.sharedTrip || null,
    offlineBusyCityId: "",
    posterShareUrl: "",
    drawerCityId: initialRoute.sharedTrip?.cityId || (guides.suzhou ? "suzhou" : pickInitialDestination()),
    liveReviewsByCity: {},
    extraLivePhotosByCity: {},
    weatherCache: {},
    lightboxItems: [],
    lightboxIndex: 0,
    deferredInstallPrompt: null,
  };

  // --- Utilities & Editorial Copy Cleaner ---
  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeUrl(url) {
    const s = String(url || "").trim();
    if (/^(https?:\/\/|\/api\/|assets\/|\.\/)/i.test(s)) {
      if (CAN_USE_CITY_PATH && /^(?:\.\/)?assets\//i.test(s)) {
        return `/${s.replace(/^\.?\//, "")}`;
      }
      return s;
    }
    return "";
  }

  function cleanEditorialText(str) {
    return String(str ?? "")
      .replace(/\*\*/g, "")
      .replace(/^[①②③④⑤⑥⑦⑧]\s*/, "")
      .replace(/【[^】]{1,18}】[:：]?\s*/g, "")
      .replace(/^(小红书|大众点评|OpenRice|马蜂窝|知乎|本地人|游客|食客)[^：:]{0,24}[:：]\s*/i, "")
      .replace(/^\s*(一定要|务必|切记)\s*/, "")
      .replace(/^(攻略别搞混|别搞混)[:：]?\s*/, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function shortLead(t, len = 18) {
    const s = cleanEditorialText(t);
    const h = s.split(/[（(；]/, 1)[0].trim();
    return h.length > len ? `${h.slice(0, len)}…` : h || "详见正文";
  }

  function shortPlaceName(str) {
    const s = String(str ?? "").replace(/\*\*/g, "").split(/[（(]/, 1)[0].trim();
    return s.length > 14 ? `${s.slice(0, 14)}…` : s;
  }

  function shortPrice(str) {
    const s = cleanEditorialText(str).split(/[（(；]/, 1)[0].trim();
    return s.length > 12 ? `${s.slice(0, 12)}…` : s || "丰俭由人";
  }

  function shortTicketBadge(t) {
    const s = cleanEditorialText(t);
    if (/免费/.test(s)) return "免费预约";
    const m = s.match(/(?:HK\$|MOP\$|¥)\s*\d+(?:\s*[-–~]\s*\d+)?/);
    if (m) return `门票 ${m[0].replace(/\s+/g, "")}`;
    return shortLead(s, 9);
  }

  function shortPhotoSpot(t) {
    const s = cleanEditorialText(t).split(/[②③；]/, 1)[0].trim();
    return s.length > 46 ? `${s.slice(0, 46)}…` : s;
  }

  function shortTransport(t) {
    const s = cleanEditorialText(t).split(/[：:①；]/, 1)[0].replace(/攻略别搞混|别搞混/g, "").trim();
    return s.length > 16 ? `${s.slice(0, 16)}…` : s || "地铁与步行优先";
  }

  function renderMiniQrSvg() {
    const pattern = [
      "111010111", "101001101", "111010111",
      "000101000", "101110101", "010011010",
      "111010101", "101001011", "111011101",
    ];
    const cells = [];
    for (let r = 0; r < pattern.length; r++) {
      for (let c = 0; c < pattern[r].length; c++) {
        if (pattern[r][c] === "1") {
          cells.push(`<rect x="${c * 6 + 3}" y="${r * 6 + 3}" width="5" height="5" rx="0.8" fill="#18181b"/>`);
        }
      }
    }
    return `<svg viewBox="0 0 60 60" role="img" aria-label="yuyouji.app 下载入口"><rect width="60" height="60" fill="#ffffff"/>${cells.join("")}</svg>`;
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
  }

  // --- Shared Persistence ---
  function getBookmarks() {
    try { return JSON.parse(localStorage.getItem(BOOKMARK_KEY) || "[]"); } catch { return []; }
  }

  function toggleBookmark(cityId, silent) {
    const list = getBookmarks();
    const idx = list.indexOf(cityId);
    let saved = false;
    if (idx >= 0) list.splice(idx, 1);
    else { list.push(cityId); saved = true; }
    localStorage.setItem(BOOKMARK_KEY, JSON.stringify(list));
    syncHeaderCounts();
    if (!silent) {
      const name = guides[cityId]?.name || manifest.destinations.find((d) => d.id === cityId)?.name || cityId;
      showToast(saved ? `已收藏「${name}」` : `已取消收藏「${name}」`);
    }
    return saved;
  }

  function getNotesMap() {
    try { return JSON.parse(localStorage.getItem(NOTES_KEY) || "{}"); } catch { return {}; }
  }

  function saveCityNote(cityId, text) {
    const map = getNotesMap();
    if (text.trim()) map[cityId] = text;
    else delete map[cityId];
    localStorage.setItem(NOTES_KEY, JSON.stringify(map));
    showToast("笔记已保存至本机");
  }

  function getTripPlans() {
    try { return JSON.parse(localStorage.getItem(PLAN_STATE_KEY) || "{}"); } catch { return {}; }
  }

  function saveTripPlans(plans) {
    localStorage.setItem(PLAN_STATE_KEY, JSON.stringify(plans));
    syncHeaderCounts();
  }

  function totalTripStops() {
    const plans = getTripPlans();
    return Object.values(plans).reduce((acc, p) => {
      const days = p?.days || {};
      return acc + Object.values(days).reduce((s, arr) => s + (Array.isArray(arr) ? arr.length : 0), 0);
    }, 0);
  }

  function syncHeaderCounts() {
    const wEl = document.getElementById("wishCount");
    const tEl = document.getElementById("tripCount");
    if (wEl) wEl.textContent = String(getBookmarks().length);
    if (tEl) tEl.textContent = String(totalTripStops());
  }

  function buildTunedTripDays(cityId, prefId, routeIndex) {
    const g = guides[cityId];
    if (!g) return {};
    const routes = g.itineraries?.routes || [];
    const lms = g.landmarks?.items || [];
    const foods = g.foods?.items || [];
    const dayCount = Math.max(1, Math.min(3, routes.length || (g.mode === "single-day" ? 1 : 2)));
    const days = {};

    if (routeIndex != null && routes[routeIndex]) {
      days[1] = (routes[routeIndex].stops || []).map((st) => ({
        time: st.time || "09:00",
        place: st.place,
        note: cleanEditorialText(st.detail || "").slice(0, 56),
        type: "路线推荐",
      }));
      return days;
    }

    if (!prefId || prefId === "standard") {
      if (routes.length) {
        routes.slice(0, 3).forEach((rt, idx) => {
          days[idx + 1] = (rt.stops || []).map((st) => ({
            time: st.time || "09:00",
            place: st.place,
            note: cleanEditorialText(st.detail || "").slice(0, 56),
            type: "路线推荐",
          }));
        });
      } else {
        days[1] = lms.slice(0, 4).map((lm, i) => ({
          time: `${9 + i * 2}:00`,
          place: lm.name,
          note: `${lm.district || ""} · ${cleanEditorialText(lm.recommendedDuration || "")}`,
          type: "景点",
        }));
      }
      return days;
    }

    // 100% Grounded Scoring strictly over verified landmarks & food shops
    const lmBlob = (lm) => `${lm.name} ${lm.category || ""} ${lm.district || ""} ${lm.description || ""} ${lm.bestTime || ""} ${lm.photoSpot || ""} ${lm.recommendedDuration || ""}`;
    const scoreLm = (lm) => {
      const s = lmBlob(lm);
      if (prefId === "easy") {
        let sc = 0;
        if (/博物馆|博物院|美术馆|古镇|游船|摇橹|小轮|公园|湖|江|茶|园林|街区|祠|平江|老街/.test(s)) sc += 3;
        if (/登山|山顶|徒步|索道|攀爬|陡|峡谷|暴走|楼梯/.test(s)) sc -= 4;
        return sc;
      }
      if (prefId === "rainy") {
        let sc = 0;
        if (/博物馆|博物院|美术馆|艺术|展览|茶馆|茶楼|茶室|书店|诚品|评弹|剧院|纪念馆|大馆|教堂|骑楼|室内|展厅|寺/.test(s)) sc += 4;
        if (/山顶|登山|海滩|徒步|露营|骑行|瀑布/.test(s)) sc -= 3;
        return sc;
      }
      if (prefId === "photo") {
        let sc = lm.photoSpot ? 2 : 0;
        if (/清晨|日出|日落|傍晚|蓝调|夜景|华灯|倒影|机位|构图|红墙|廊桥/.test(s)) sc += 3;
        return sc;
      }
      return 0;
    };

    const rankedLms = [...lms].sort((a, b) => scoreLm(b) - scoreLm(a));
    const lmToStop = (lm, time, noteOverride) => ({
      time,
      place: lm.name,
      note: noteOverride || `${shortLead(lm.district, 12)}${lm.recommendedDuration ? ` · ${shortLead(lm.recommendedDuration, 10)}` : ""}`,
      type: "景点",
    });
    const fdToStop = (fd, time) => {
      const dishes = (fd.mustOrder || []).slice(0, 2).map((d) => cleanEditorialText(d).split(/[（(]/, 1)[0].trim()).filter(Boolean);
      return {
        time,
        place: fd.name,
        note: `${dishes.length ? `招牌：${dishes.join("、")} · ` : ""}${shortPrice(fd.avgPrice)}`,
        type: "老店",
      };
    };

    let li = 0;
    let fi = 0;
    const takeLm = () => (rankedLms.length ? rankedLms[li++ % rankedLms.length] : null);
    const takeFd = () => (foods.length ? foods[fi++ % foods.length] : null);

    for (let d = 1; d <= dayCount; d++) {
      const list = [];
      if (prefId === "foodie") {
        const b1 = takeFd(); if (b1) list.push(fdToStop(b1, "08:30"));
        const s1 = takeLm(); if (s1) list.push(lmToStop(s1, "10:15"));
        const b2 = takeFd(); if (b2) list.push(fdToStop(b2, "12:30"));
        const s2 = takeLm(); if (s2) list.push(lmToStop(s2, "14:45"));
        const b3 = takeFd(); if (b3) list.push(fdToStop(b3, "18:30"));
      } else if (prefId === "photo") {
        const s1 = takeLm(); if (s1) list.push(lmToStop(s1, "08:00", shortPhotoSpot(s1.photoSpot || s1.bestTime)));
        const b1 = takeFd(); if (b1) list.push(fdToStop(b1, "12:15"));
        const s2 = takeLm(); if (s2) list.push(lmToStop(s2, "14:30", shortPhotoSpot(s2.photoSpot || s2.bestTime)));
        const s3 = takeLm(); if (s3) list.push(lmToStop(s3, "17:15", shortPhotoSpot(s3.photoSpot || s3.bestTime)));
      } else if (prefId === "rainy") {
        const s1 = takeLm(); if (s1) list.push(lmToStop(s1, "09:30"));
        const b1 = takeFd(); if (b1) list.push(fdToStop(b1, "12:00"));
        const s2 = takeLm(); if (s2) list.push(lmToStop(s2, "14:00"));
        const s3 = takeLm(); if (s3) list.push(lmToStop(s3, "16:30"));
        const b2 = takeFd(); if (b2) list.push(fdToStop(b2, "18:30"));
      } else {
        // easy
        const s1 = takeLm(); if (s1) list.push(lmToStop(s1, "09:30"));
        const b1 = takeFd(); if (b1) list.push(fdToStop(b1, "12:15"));
        const s2 = takeLm(); if (s2) list.push(lmToStop(s2, "14:30"));
        const s3 = takeLm(); if (s3) list.push(lmToStop(s3, "17:00"));
      }
      if (list.length) days[d] = list;
    }
    return days;
  }

  function applyCityRouteToPlan(cityId, routeIndex, meta) {
    const g = guides[cityId];
    if (!g) return;
    const dest = manifest.destinations.find((d) => d.id === cityId) || {};
    const prefId = meta?.preference || state.tripPreference || "standard";
    const prefOpt = TRIP_PREF_OPTIONS.find((o) => o.id === prefId) || TRIP_PREF_OPTIONS[0];
    const plans = getTripPlans();
    const days = buildTunedTripDays(cityId, prefId, routeIndex);
    const dayCount = Object.keys(days).length;
    const chosenDate = meta?.startDate || state.tripStartDate || defaultNextSaturday();
    const chosenOpt = TRAVELER_OPTIONS.find((o) => o.id === (meta?.travelers || state.tripTravelers)) || TRAVELER_OPTIONS[1];
    const estTotal = Math.round(dayCount * parseAvgBudget(dest) * chosenOpt.mult);

    plans[cityId] = {
      ...(plans[cityId] || {}),
      numDays: Math.max(dayCount, plans[cityId]?.numDays || dayCount),
      travelers: Math.round(chosenOpt.mult),
      startDate: chosenDate,
      travelersLabel: chosenOpt.label,
      preference: prefOpt.id,
      preferenceLabel: prefOpt.label,
      estimatedCost: estTotal,
      days,
      budget: plans[cityId]?.budget || {
        transport: 1600,
        hotelPerNight: g.region === "港澳" ? 900 : 450,
        foodPerDay: g.region === "港澳" ? 350 : 200,
        tickets: 300,
        localTransit: 150,
        shopping: 500,
      },
      packing: plans[cityId]?.packing || [],
    };
    saveTripPlans(plans);
    state.sharedTripBanner = null;
    state.drawerCityId = cityId;
    openTripDrawer();
    showToast(`已按「${prefOpt.label}」生成「${g.name}」${dayCount} 日行程`);
  }

  function getTripShareUrl(cityId, plan) {
    const token = encodeSharedTrip(cityId, plan);
    if (!token) return "";
    const origin = /^https?:$/i.test(window.location.protocol) && !IS_NATIVE_SHELL
      ? window.location.origin
      : "https://yuyouji.app";
    return `${origin}/#trip/${token}`;
  }

  function copyTripShareLink(cityId, plan) {
    const url = getTripShareUrl(cityId, plan);
    if (!url) { showToast("当前行程为空，暂无法生成分享链接"); return ""; }
    state.posterShareUrl = url;
    navigator.clipboard?.writeText(url).catch(() => {});
    showToast("已复制行程分享链接，打开即可还原整份日程");
    return url;
  }

  // --- Per-City Offline Packs (CacheStorage: yuyouji-city-packs-v1) ---
  function getOfflinePacksMeta() {
    try { return JSON.parse(localStorage.getItem(OFFLINE_PACKS_KEY) || "{}"); } catch { return {}; }
  }

  function saveOfflinePacksMeta(meta) {
    try { localStorage.setItem(OFFLINE_PACKS_KEY, JSON.stringify(meta)); } catch {}
  }

  function collectCityOfflineUrls(cityId) {
    const g = guides[cityId];
    if (!g) return [];
    const rawSet = new Set();
    const addRel = (u) => {
      const s = String(u || "").trim();
      if (!s || /^https?:\/\//i.test(s) || /^data:/i.test(s)) return;
      rawSet.add(s.replace(/^\.?\//, ""));
    };
    addRel(g.hero?.image);
    (g.landmarks?.items || []).forEach((x) => addRel(x.image));
    (g.foods?.items || []).forEach((x) => addRel(x.image));
    (g.historyAndCulture?.culturalThemes || []).forEach((x) => addRel(x.image));
    return Array.from(rawSet);
  }

  async function downloadCityOfflinePack(cityId, onProgress) {
    const g = guides[cityId];
    if (!g || !("caches" in window)) {
      showToast("当前浏览器不支持离线缓存空间");
      return;
    }
    const rels = collectCityOfflineUrls(cityId);
    if (!rels.length) return;
    state.offlineBusyCityId = cityId;
    const basePrefix = IS_NATIVE_SHELL ? "https://yuyouji.app/" : "/";
    const cache = await caches.open(CITY_PACK_CACHE);
    let done = 0;
    let totalBytes = 0;
    for (const rel of rels) {
      const fetchUrl = `${basePrefix}${rel}`;
      try {
        const res = await fetch(fetchUrl);
        if (res && res.ok) {
          const clone = res.clone();
          const buf = await res.arrayBuffer();
          totalBytes += buf.byteLength;
          await cache.put(fetchUrl, clone);
          if (!IS_NATIVE_SHELL) {
            await cache.put(`/${rel}`, await cache.match(fetchUrl));
          }
        }
      } catch {}
      done += 1;
      if (onProgress) onProgress(done, rels.length);
    }
    if (!IS_NATIVE_SHELL) {
      try {
        const pageRes = await fetch(`/city/${encodeURIComponent(cityId)}/`);
        if (pageRes && pageRes.ok) await cache.put(`/city/${encodeURIComponent(cityId)}/`, pageRes);
      } catch {}
    }
    const meta = getOfflinePacksMeta();
    meta[cityId] = {
      name: g.name,
      count: rels.length,
      sizeMb: Math.max(0.1, Math.round((totalBytes / (1024 * 1024)) * 10) / 10),
      urls: rels.map((rel) => `${basePrefix}${rel}`),
      cachedAt: new Date().toISOString().slice(0, 10),
    };
    saveOfflinePacksMeta(meta);
    state.offlineBusyCityId = "";
    showToast(`「${g.name}」已离线缓存（${rels.length} 张实景图）`);
  }

  async function removeCityOfflinePack(cityId) {
    const meta = getOfflinePacksMeta();
    const entry = meta[cityId];
    if ("caches" in window && entry?.urls) {
      const cache = await caches.open(CITY_PACK_CACHE);
      for (const u of entry.urls) {
        await cache.delete(u).catch(() => {});
        try {
          const p = new URL(u, window.location.origin).pathname;
          await cache.delete(p).catch(() => {});
        } catch {}
      }
      await cache.delete(`/city/${encodeURIComponent(cityId)}/`).catch(() => {});
    }
    delete meta[cityId];
    saveOfflinePacksMeta(meta);
    showToast("已释放该城市离线缓存");
  }

  function renderOfflinePacksManager() {
    const slot = document.getElementById("offlinePacksManagerSlot");
    if (!slot) return;
    const meta = getOfflinePacksMeta();
    const ids = Object.keys(meta);
    if (!ids.length) {
      slot.innerHTML = '<div class="offline-pack-empty">暂未离线缓存任何城市。打开任意城市页点击「离线缓存本城」即可断网浏览全部实景图。</div>';
      return;
    }
    slot.innerHTML = ids
      .map((id) => {
        const it = meta[id];
        return `
          <div class="offline-pack-row">
            <div>
              <strong>${esc(it.name || id)}</strong>
              <div><span>${it.count} 张实景图 · 约 ${it.sizeMb} MB · ${esc(it.cachedAt || "")}</span></div>
            </div>
            <div style="display:flex;gap:6px;">
              <button type="button" class="btn-pine btn-sm-com" data-opack-open="${esc(id)}">打开</button>
              <button type="button" class="btn-secondary-com btn-sm-com" data-opack-rm="${esc(id)}">释放</button>
            </div>
          </div>`;
      })
      .join("");
    slot.querySelectorAll("[data-opack-open]").forEach((b) =>
      b.addEventListener("click", () => { closeInstallModal(); selectDestination(b.dataset.opackOpen); })
    );
    slot.querySelectorAll("[data-opack-rm]").forEach((b) =>
      b.addEventListener("click", async () => { await removeCityOfflinePack(b.dataset.opackRm); renderOfflinePacksManager(); })
    );
  }

  // --- High-DPI 2x Canvas Itinerary Long-Image Poster ---
  function wrapCanvasText(ctx, text, maxWidth) {
    const chars = Array.from(String(text || ""));
    const lines = [];
    let line = "";
    for (const ch of chars) {
      const test = line + ch;
      if (ctx.measureText(test).width > maxWidth && line) {
        lines.push(line);
        line = ch;
      } else {
        line = test;
      }
    }
    if (line) lines.push(line);
    return lines;
  }

  function drawRoundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  async function openTripPosterModal(cityId, plan) {
    const g = guides[cityId];
    if (!g || !plan?.days) return;
    const modal = document.getElementById("tripPosterModal");
    const loading = document.getElementById("tripPosterLoading");
    const imgEl = document.getElementById("tripPosterImg");
    const dlBtn = document.getElementById("downloadTripPosterBtn");
    const titleEl = document.getElementById("tripPosterTitle");
    if (!modal || !imgEl) return;

    state.posterShareUrl = getTripShareUrl(cityId, plan);
    titleEl.textContent = `${g.name} · 行程长图海报`;
    loading.hidden = false;
    loading.textContent = "正在渲染 2x 高清长图…";
    imgEl.hidden = true;
    modal.hidden = false;

    const dayKeys = Object.keys(plan.days).sort((a, b) => Number(a) - Number(b));
    const W = 750;
    const DPR = 2;
    const padX = 36;
    const innerW = W - padX * 2;
    const fontSans = '"PingFang SC", "Hiragino Sans GB", "Noto Sans SC", sans-serif';
    const fontSerif = '"Songti SC", "STSong", "Noto Serif SC", Georgia, serif';

    // Measure height dynamically
    const probe = document.createElement("canvas").getContext("2d");
    let bodyH = 260; // Header
    bodyH += 28;
    const dayLayouts = dayKeys.map((dk) => {
      const stops = plan.days[dk] || [];
      let h = 58;
      const measuredStops = stops.map((st) => {
        probe.font = `600 16px ${fontSans}`;
        const nameLines = wrapCanvasText(probe, shortPlaceName(st.place), innerW - 120);
        probe.font = `400 13px ${fontSans}`;
        const noteLines = st.note ? wrapCanvasText(probe, cleanEditorialText(st.note), innerW - 120).slice(0, 2) : [];
        const rowH = Math.max(44, nameLines.length * 22 + noteLines.length * 18 + 18);
        h += rowH;
        return { time: st.time || "弹性", nameLines, noteLines, rowH };
      });
      h += 18;
      bodyH += h + 18;
      return { dk, stops: measuredStops, h };
    });
    const footerH = 148;
    const H = Math.max(680, bodyH + footerH + 34);

    const canvas = document.createElement("canvas");
    canvas.width = W * DPR;
    canvas.height = H * DPR;
    const ctx = canvas.getContext("2d");
    ctx.scale(DPR, DPR);

    // Background Porcelain
    ctx.fillStyle = "#FAF8F4";
    ctx.fillRect(0, 0, W, H);

    // Deep Celadon Pine Header
    ctx.fillStyle = "#153D33";
    ctx.fillRect(0, 0, W, 260);

    // Subtle Hero Photo on Right of Header
    const heroRel = safeUrl(g.hero?.image);
    if (heroRel) {
      try {
        const heroImg = await new Promise((res, rej) => {
          const im = new Image();
          im.crossOrigin = "anonymous";
          im.onload = () => res(im);
          im.onerror = rej;
          im.src = heroRel;
        });
        ctx.save();
        drawRoundRect(ctx, W - 246, 36, 210, 188, 16);
        ctx.clip();
        const ratio = Math.max(210 / heroImg.width, 188 / heroImg.height);
        const dw = heroImg.width * ratio;
        const dh = heroImg.height * ratio;
        ctx.drawImage(heroImg, W - 246 + (210 - dw) / 2, 36 + (188 - dh) / 2, dw, dh);
        ctx.restore();
      } catch {}
    }

    ctx.fillStyle = "#E8B99D";
    ctx.font = `600 12px ${fontSans}`;
    ctx.fillText("瑜游记 YUYOUJI · 出行路书", padX, 58);

    ctx.fillStyle = "#FFFFFF";
    ctx.font = `700 34px ${fontSerif}`;
    ctx.fillText(`${g.name} · ${dayKeys.length} 日行程`, padX, 108);

    ctx.fillStyle = "rgba(255,255,255,0.82)";
    ctx.font = `400 14px ${fontSans}`;
    const subLines = wrapCanvasText(ctx, g.subtitle || "", W - 300).slice(0, 2);
    subLines.forEach((l, i) => ctx.fillText(l, padX, 140 + i * 22));

    const metaChips = [];
    if (plan.startDate) metaChips.push(plan.startDate);
    if (plan.travelersLabel) metaChips.push(plan.travelersLabel);
    if (plan.preferenceLabel) metaChips.push(plan.preferenceLabel);
    if (plan.estimatedCost) metaChips.push(`约 ¥${Number(plan.estimatedCost).toLocaleString("zh-CN")}`);
    let cx = padX;
    metaChips.forEach((txt) => {
      ctx.font = `600 12px ${fontSans}`;
      const cw = ctx.measureText(txt).width + 20;
      ctx.fillStyle = "rgba(255,255,255,0.14)";
      drawRoundRect(ctx, cx, 194, cw, 28, 14);
      ctx.fill();
      ctx.fillStyle = "#FAF8F4";
      ctx.fillText(txt, cx + 10, 212);
      cx += cw + 8;
    });

    // Day Cards
    let y = 286;
    dayLayouts.forEach((dl) => {
      ctx.fillStyle = "#FFFFFF";
      drawRoundRect(ctx, padX, y, innerW, dl.h, 16);
      ctx.fill();
      ctx.strokeStyle = "#E6E1D6";
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = "#1D4E42";
      drawRoundRect(ctx, padX + 20, y + 18, 72, 26, 8);
      ctx.fill();
      ctx.fillStyle = "#FFFFFF";
      ctx.font = `700 13px ${fontSans}`;
      ctx.fillText(`Day ${dl.dk}`, padX + 37, y + 36);

      ctx.fillStyle = "#71717A";
      ctx.font = `500 12.5px ${fontSans}`;
      ctx.fillText(`${dl.stops.length} 个精选站点`, padX + 104, y + 36);

      let sy = y + 58;
      dl.stops.forEach((st, idx) => {
        if (idx > 0) {
          ctx.strokeStyle = "#F0ECE2";
          ctx.beginPath();
          ctx.moveTo(padX + 20, sy - 6);
          ctx.lineTo(padX + innerW - 20, sy - 6);
          ctx.stroke();
        }
        ctx.fillStyle = "#C85A32";
        ctx.font = `700 13px ${fontSans}`;
        ctx.fillText(st.time, padX + 22, sy + 16);

        ctx.fillStyle = "#18181B";
        ctx.font = `600 16px ${fontSans}`;
        st.nameLines.forEach((nl, ni) => ctx.fillText(nl, padX + 94, sy + 17 + ni * 22));

        if (st.noteLines.length) {
          ctx.fillStyle = "#52525B";
          ctx.font = `400 13px ${fontSans}`;
          const ny = sy + 17 + st.nameLines.length * 22;
          st.noteLines.forEach((nt, ni) => ctx.fillText(nt, padX + 94, ny + ni * 18));
        }
        sy += st.rowH;
      });
      y += dl.h + 18;
    });

    // Footer Reminder + QR
    ctx.fillStyle = "#F2EFE9";
    drawRoundRect(ctx, padX, y, innerW, footerH, 16);
    ctx.fill();

    const tipTxt = cleanEditorialText(g.practicalTips?.[0]?.detail || "热门场馆请提前确认官方预约时段与闭馆日。");
    ctx.fillStyle = "#C85A32";
    ctx.font = `700 12.5px ${fontSans}`;
    ctx.fillText("行前提醒", padX + 22, y + 32);
    ctx.fillStyle = "#3F3F46";
    ctx.font = `400 12.5px ${fontSans}`;
    wrapCanvasText(ctx, tipTxt, innerW - 165).slice(0, 3).forEach((l, i) => ctx.fillText(l, padX + 22, y + 54 + i * 19));

    ctx.fillStyle = "#153D33";
    ctx.font = `700 13px ${fontSans}`;
    ctx.fillText("yuyouji.app · 瑜游记山海行纪", padX + 22, y + 124);

    // Draw Mini QR Matrix on right
    const qx = padX + innerW - 108;
    const qy = y + 22;
    ctx.fillStyle = "#FFFFFF";
    drawRoundRect(ctx, qx - 8, qy - 8, 96, 96, 10);
    ctx.fill();
    const pattern = [
      "111010111", "101001101", "111010111",
      "000101000", "101110101", "010011010",
      "111010101", "101001011", "111011101",
    ];
    ctx.fillStyle = "#18181B";
    for (let r = 0; r < pattern.length; r++) {
      for (let c = 0; c < pattern[r].length; c++) {
        if (pattern[r][c] === "1") ctx.fillRect(qx + c * 8.8, qy + r * 8.8, 7.2, 7.2);
      }
    }

    try {
      const dataUrl = canvas.toDataURL("image/png");
      imgEl.src = dataUrl;
      imgEl.hidden = false;
      loading.hidden = true;
      if (dlBtn) {
        dlBtn.href = dataUrl;
        dlBtn.download = `瑜游记-${g.name}-${dayKeys.length}日行程.png`;
      }
    } catch (err) {
      loading.textContent = "长图生成失败，请使用「导出 PDF」或稍后重试。";
    }
  }

  // --- Data Helpers ---
  function getUnlockedDestinations() {
    return (manifest.destinations || []).filter((d) => guides[d.id]);
  }

  function parseAvgBudget(dest) {
    const raw = dest?.budgetShort || guides[dest?.id]?.quickFacts?.budgetPerDay || "";
    const nums = (raw.match(/\d{2,4}/g) || []).map(Number).filter((n) => n >= 80 && n <= 4000);
    if (!nums.length) return 450;
    if (nums.length >= 2) return Math.round((nums[0] + nums[1]) / 2);
    return nums[0];
  }

  function parseMinBudget(dest) {
    const raw = dest?.budgetShort || guides[dest?.id]?.quickFacts?.budgetPerDay || "";
    const nums = (raw.match(/\d{2,4}/g) || []).map(Number).filter((n) => n >= 80 && n <= 4000);
    return nums[0] || 400;
  }

  function parseDaysBucket(dest) {
    const raw = dest?.daysShort || guides[dest?.id]?.quickFacts?.recommendedDays || "";
    const nums = (raw.match(/[1-9]/g) || []).map(Number);
    const maxD = nums.length ? Math.max(...nums) : dest?.mode === "single-day" ? 2 : 3;
    const minD = nums.length ? Math.min(...nums) : 2;
    const buckets = new Set();
    if (minD <= 2 || dest?.mode === "single-day") buckets.add("1-2");
    if ((minD <= 4 && maxD >= 3) || dest?.mode === "multi-day") buckets.add("3-4");
    if (maxD >= 5) buckets.add("5+");
    return buckets;
  }

  function cityRating(dest) {
    const revs = guides[dest?.id]?.reviews?.items || [];
    if (!revs.length) return "4.8";
    const avg = revs.reduce((s, r) => s + (Number(r.rating) || 4.8), 0) / revs.length;
    return Math.min(4.9, Math.max(4.6, avg)).toFixed(1);
  }

  function citySearchText(dest) {
    const g = guides[dest.id];
    return [
      dest.name, dest.englishName, dest.region, dest.province, dest.tagline,
      ...(dest.tags || []),
      ...(g?.landmarks?.items || []).map((x) => `${x.name} ${x.district || ""}`),
      ...(g?.foods?.items || []).map((x) => `${x.name} ${x.type || ""} ${(x.mustOrder || []).join(" ")}`),
    ].join(" ").toLowerCase();
  }

  function matchesIntent(dest, intent) {
    if (intent === "all") return true;
    const txt = citySearchText(dest);
    const days = parseDaysBucket(dest);
    if (intent === "snow") return ["harbin", "beijing", "yanji", "altay"].includes(dest.id) || /冰|雪|暖冬|冬/.test(txt);
    if (intent === "weekend") return days.has("1-2");
    if (intent === "history") return /古都|城墙|故宫|石窟|博物|六朝|园林|古城|历史|晋商|丝路/.test(txt);
    if (intent === "food") return ["shunde", "chaozhou", "chengdu", "chongqing", "guangzhou", "xian", "changsha", "yanji", "wuhan"].includes(dest.id) || /早茶|火锅|茶餐厅|碳水|头汤面|双皮奶|烤肉/.test(txt);
    if (intent === "hkmo") return dest.region === "港澳";
    return true;
  }

  function matchesSeason(dest, season) {
    if (season === "all") return true;
    const g = guides[dest.id];
    const sTxt = `${g?.quickFacts?.bestSeason || ""} ${dest.tagline || ""}`;
    if (season === "snow") return ["harbin", "yanji", "beijing"].includes(dest.id) || /冰雪|雪景/.test(sTxt);
    if (season === "warm") return ["hong-kong", "macau", "quanzhou", "xiamen", "guangzhou", "shunde", "chaozhou", "dali", "guilin-yangshuo"].includes(dest.id);
    if (season === "winter") return /12|1 月|冬|四季皆宜|10 月至次年/.test(sTxt);
    return true;
  }

  function fallbackWeatherText(cityId) {
    const map = {
      suzhou: "9°C 晴", "hong-kong": "19°C 多云", macau: "20°C 晴",
      quanzhou: "17°C 晴", harbin: "小雪 -14°C", xiamen: "18°C 晴",
      beijing: "2°C 晴", shanghai: "10°C 多云", chengdu: "11°C 阴",
      xian: "4°C 多云", shunde: "20°C 晴", guangzhou: "19°C 多云",
      yangzhou: "8°C 晴", qingdao: "4°C 晴", lhasa: "6°C 晴",
    };
    return map[cityId] || "当季可游";
  }

  async function fetchQuickWeatherBadge(cityId) {
    if (state.weatherCache[cityId]) return state.weatherCache[cityId];
    const geo = guides[cityId]?.geo;
    if (!geo?.lat || !geo?.lng || !window.TravelApiConnectors?.fetchWeather) return null;
    try {
      const w = await window.TravelApiConnectors.fetchWeather(geo.lat, geo.lng);
      if (w?.current) {
        const val = `${w.current.temp}°C ${w.current.label || ""}`.trim();
        state.weatherCache[cityId] = val;
        return val;
      }
    } catch {}
    return null;
  }

  // --- Navigation ---
  function isProdApexOrSubdomain() {
    const h = window.location.hostname.toLowerCase();
    return h === "yuyouji.app" || h.endsWith(".yuyouji.app");
  }

  function navigateToSubsite(viewName) {
    if (isProdApexOrSubdomain()) {
      const curHost = window.location.hostname.toLowerCase();
      const targetMap = {
        home: "https://yuyouji.app/",
        workbench: "https://yuyouji.app/#workbench",
        routes: "https://yuyouji.app/#routes",
        guide: `https://yuyouji.app/#${encodeURIComponent(state.selectedId || pickInitialDestination())}`,
        map: "https://map.yuyouji.app/",
        food: "https://food.yuyouji.app/",
        plan: "https://plan.yuyouji.app/",
        api: "https://api.yuyouji.app/",
        overview: "https://yuyouji.app/#overview",
      };
      if (targetMap[viewName]) {
        const destUrl = new URL(targetMap[viewName]);
        if (destUrl.hostname !== curHost) {
          window.location.href = targetMap[viewName];
          return;
        }
      }
    }
    state.view = viewName;
    const onCityPath = /^\/city\//i.test(window.location.pathname);
    if (viewName === "home") {
      state.citySubdomain = null;
      if (history.pushState) {
        history.pushState(null, "", CAN_USE_CITY_PATH && onCityPath ? "/" : (window.location.pathname + window.location.search));
      }
    } else if (viewName === "guide") {
      state.selectedId = state.selectedId || pickInitialDestination();
      if (history.pushState) {
        const nextUrl = CAN_USE_CITY_PATH && guides[state.selectedId]
          ? `/city/${encodeURIComponent(state.selectedId)}/`
          : `#${encodeURIComponent(state.selectedId)}`;
        if (window.location.pathname !== nextUrl) history.pushState(null, "", nextUrl);
      }
    } else if (history.pushState) {
      const nextUrl = CAN_USE_CITY_PATH && onCityPath ? `/#${viewName}` : `#${viewName}`;
      history.pushState(null, "", nextUrl);
    }
    renderCurrentView();
  }

  function selectDestination(cityId, initialTab) {
    state.selectedId = cityId;
    state.view = "guide";
    state.cityTab = initialTab || "spots";
    state.showAllSpots = false;
    state.showAllFoods = false;
    state.reviewPlatform = "全部";
    state.citySubdomain = null;
    if (history.pushState) {
      const nextUrl = CAN_USE_CITY_PATH && guides[cityId]
        ? `/city/${encodeURIComponent(cityId)}/`
        : `#${encodeURIComponent(cityId)}`;
      if (window.location.pathname !== nextUrl || window.location.hash) {
        history.pushState(null, "", nextUrl);
      }
    }
    closeMobileSidebar();
    renderCurrentView();
  }

  function updateTopbarNav() {
    const navMatch = state.view === "guide" ? "home" : state.view;
    document.querySelectorAll(".view-pill.main-nav-link").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.view === navMatch);
    });
    document.querySelectorAll(".tabbar-btn[data-tab]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tab === navMatch);
    });
    syncHeaderCounts();
  }

  // --- Directory Sidebar Drawer ---
  function renderSidebarStats() {
    const s = manifest.stats;
    const pct = s.totalPlanned ? Math.max(4, Math.round((s.unlockedCount / s.totalPlanned) * 100)) : 0;
    document.getElementById("sidebarStats").innerHTML = `
      <div class="mini-progress-top"><span>合集收录进度</span><strong>${s.unlockedCount} / ${s.totalPlanned} 站</strong></div>
      <div class="mini-progress-bar"><div class="mini-progress-fill" style="width:${pct}%"></div></div>
      <div class="mini-stat-pills"><span>${s.totalLandmarks} 打卡点</span><span>${s.totalFoods} 老店</span><span>${s.totalReviews} 口碑</span></div>`;
  }

  function renderRegionChips() {
    const container = document.getElementById("regionChips");
    const regions = ["全部", ...(manifest.regions || [])];
    container.innerHTML = regions
      .map((r) => `<button class="region-chip ${state.regionFilter === r ? "active" : ""}" data-region="${esc(r)}">${esc(r)}</button>`)
      .join("");
  }

  function statusBadgeHtml(dest) {
    if (dest.status === "completed") return '<span class="dest-status-badge completed">已完结</span>';
    if (dest.status === "in-progress") return `<span class="dest-status-badge in-progress">连载 ${dest.currentStage}/${dest.totalStages}</span>`;
    return `<span class="dest-status-badge planned">${dest.mode === "single-day" ? "1日篇" : "3日深"}</span>`;
  }

  function renderDestinationList() {
    const container = document.getElementById("destinationList");
    const q = state.searchQuery.toLowerCase();
    const filtered = manifest.destinations.filter((d) => {
      if (state.regionFilter !== "全部" && d.region !== state.regionFilter) return false;
      if (state.statusFilter === "unlocked" && d.status === "planned") return false;
      if (state.statusFilter === "planned" && d.status !== "planned") return false;
      if (q && !citySearchText(d).includes(q)) return false;
      return true;
    });
    if (!filtered.length) {
      container.innerHTML = `<div class="empty-live-box" style="margin:8px 4px;padding:18px 12px;">没有匹配的城市或关键词</div>`;
      return;
    }
    container.innerHTML = filtered.map((d) => `
      <button class="dest-item ${d.status} ${state.view === "guide" && state.selectedId === d.id ? "active" : ""}" data-id="${esc(d.id)}">
        <div class="dest-item-top">
          <div class="dest-title-wrap">
            <span class="dest-order">${String(d.order).padStart(2, "0")}</span>
            <span class="dest-name">${esc(d.name)}</span>
            <span class="dest-region-tag">${esc(d.region)}</span>
          </div>
          ${statusBadgeHtml(d)}
        </div>
        <div class="dest-tagline">${esc(d.tagline || "")}</div>
      </button>`).join("");
  }

  function openMobileSidebar() {
    document.getElementById("sidebar")?.classList.add("open");
    document.getElementById("sidebarBackdrop")?.classList.add("open");
  }

  function closeMobileSidebar() {
    document.getElementById("sidebar")?.classList.remove("open");
    document.getElementById("sidebarBackdrop")?.classList.remove("open");
  }

  // --- Shared Card Component (Subframe 4:3) ---
  function renderDestCard(dest) {
    const g = guides[dest.id];
    const img = safeUrl(dest.heroImage || g?.hero?.image);
    const saved = getBookmarks().includes(dest.id);
    const rating = cityRating(dest);
    const days = dest.daysShort || (dest.mode === "single-day" ? "1–2 天" : "2–4 天");
    const avg = parseAvgBudget(dest);
    return `
      <article class="dest-card" data-open-city="${esc(dest.id)}">
        <div class="dest-card-media">
          ${img ? `<img loading="lazy" decoding="async" src="${esc(img)}" alt="${esc(dest.name)}" />` : ""}
          <span class="media-pill-rating">${rating}分</span>
          <button type="button" class="wish-heart-btn ${saved ? "saved" : ""}" data-wish="${esc(dest.id)}" aria-label="收藏 ${esc(dest.name)}">${saved ? "♥" : "♡"}</button>
        </div>
        <div class="dest-card-body">
          <h3>${esc(dest.name)}</h3>
          <p class="dest-card-tagline">${esc(dest.tagline || "")}</p>
          <div class="dest-card-foot">
            <span>${esc(days)}</span>
            <span class="sep">|</span>
            <strong>日均 ¥${avg}</strong>
          </div>
        </div>
      </article>`;
  }

  // =========================================================================
  // TIME-DRIVEN AUTO-ROLLING CURATION ENGINE (Season + Time-of-Day + Freshness)
  // =========================================================================
  function seededHash(str, seed) {
    let h = seed | 0;
    const s = String(str || "");
    for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
    return Math.abs(h);
  }

  function bestSeasonMatchesMonth(raw, month) {
    const txt = String(raw || "");
    if (!txt) return false;
    if (/四季皆宜|全年皆宜|全年/.test(txt)) return true;
    const single = new RegExp(`(?<!\\d)${month}\\s*月`);
    if (single.test(txt)) return true;
    const rangeRe = /(\d{1,2})\s*[-–~至]\s*(?:次年\s*)?(\d{1,2})\s*月/g;
    let m;
    while ((m = rangeRe.exec(txt))) {
      const a = Number(m[1]);
      const b = Number(m[2]);
      if (a >= 1 && a <= 12 && b >= 1 && b <= 12) {
        if (a <= b ? (month >= a && month <= b) : (month >= a || month <= b)) return true;
      }
    }
    return false;
  }

  function getTimeCurationContext(nowDate) {
    const now = nowDate || new Date();
    const month = now.getMonth() + 1;
    const hour = now.getHours();
    const minute = now.getMinutes();
    const hm = hour * 60 + minute;
    const slotSeed = Math.floor(now.getTime() / (1000 * 60 * 30));

    let seasonKey = "winter";
    let seasonLabel = "冬日山海";
    let seasonRegex = /冬|雪|暖|温泉|避寒|圣诞|跨年|腊月/;
    if (month >= 3 && month <= 5) {
      seasonKey = "spring"; seasonLabel = "春和景明"; seasonRegex = /春|花|踏青|梅雨|清明|樱/;
    } else if (month >= 6 && month <= 8) {
      seasonKey = "summer"; seasonLabel = "盛夏避暑"; seasonRegex = /夏|避暑|海|草原|高原|荷花/;
    } else if (month >= 9 && month <= 11) {
      seasonKey = "autumn"; seasonLabel = "金秋风物"; seasonRegex = /秋|红叶|银杏|桂花|胡杨|大闸蟹/;
    }

    let daySlot = "midday";
    let label = "午后漫行";
    let heroHint = "老城街巷漫步与街坊口碑正餐";
    let foodKicker = "午间风味 · 百年老菜与午后茶点";
    let foodRegex = /老菜|苏帮|粤菜|川菜|鲁菜|烧鹅|卤鹅|姜母鸭|双皮奶|糖水|茶餐厅|下午茶|咖啡|点心/;
    if (hm >= 300 && hm < 660) {
      daySlot = "morning"; label = "晨光慢游"; heroHint = "早茶头汤面与清晨第一缕园林晨光";
      foodKicker = "今晨寻味 · 本地早茶与早市头汤";
      foodRegex = /早茶|头汤面|早点|过早|锅边|面线糊|肠粉|生煎|汤团|包子|豆汁|牛肉汤|米粉/;
    } else if (hm >= 990 && hm < 1230) {
      daySlot = "sunset"; label = "暮色蓝调"; heroHint = "江海落日机位与晚风微醺餐桌";
      foodKicker = "晚市正当时 · 招牌老字号与地方大菜";
      foodRegex = /海鲜|火锅|牛肉|煲仔饭|烧腊|茶楼|小馆|烤鸭|涮肉|排档|鱼/;
    } else if (hm >= 1230 || hm < 300) {
      daySlot = "night"; label = "夜色烟火"; heroHint = "古城夜游灯影与越夜越香的老铺";
      foodKicker = "深夜食堂 · 夜市排档与热腾宵夜";
      foodRegex = /夜市|夜宵|串串|烧烤|烤肉|大排档|卤味|小龙虾|牛杂|糖水|砂锅|生腌|火锅/;
    }

    const changelog = manifest.changelog || [];
    const freshScoreMap = {};
    changelog.slice(0, 8).forEach((entry, idx) => {
      if (entry?.cityId && freshScoreMap[entry.cityId] == null) {
        freshScoreMap[entry.cityId] = Math.max(1, 6 - idx);
      }
    });

    return { month, seasonKey, seasonLabel, seasonRegex, daySlot, label, heroHint, foodKicker, foodRegex, slotSeed, freshScoreMap };
  }

  function resolveCollectionCityIds(col, unlocked) {
    const idSet = new Set(col.cityIds || []);
    unlocked.forEach((d) => {
      if (idSet.has(d.id)) return;
      const summaryTxt = [d.name, d.province, d.tagline, ...(d.tags || [])].join(" ");
      if (col.matchRegex && col.matchRegex.test(summaryTxt)) idSet.add(d.id);
    });
    return unlocked.filter((d) => idSet.has(d.id)).map((d) => d.id);
  }

  function rankDestinationsForTime(unlocked, timeCtx) {
    return [...unlocked].sort((a, b) => {
      const scoreOf = (d) => {
        const g = guides[d.id];
        const bs = g?.quickFacts?.bestSeason || "";
        let sc = 0;
        if (bestSeasonMatchesMonth(bs, timeCtx.month)) sc += 4;
        if (timeCtx.seasonRegex.test(`${bs} ${d.tagline || ""}`)) sc += 2;
        if (timeCtx.freshScoreMap[d.id]) sc += timeCtx.freshScoreMap[d.id];
        if (timeCtx.daySlot === "night" && /夜|灯|维港|洪崖洞|夜市|大唐/.test(citySearchText(d))) sc += 2;
        if (timeCtx.daySlot === "morning" && /园林|早茶|西湖|头汤|古镇|古村/.test(citySearchText(d))) sc += 2;
        const tie = (seededHash(d.id, timeCtx.slotSeed) % 100) / 100;
        return sc + tie;
      };
      return scoreOf(b) - scoreOf(a);
    });
  }

  function buildHomeHeroSlides(ranked, timeCtx) {
    const slides = [];
    const usedIds = new Set();
    const usedRegions = new Set();
    const newestId = manifest.changelog?.[0]?.cityId;
    if (newestId && guides[newestId]) {
      const d = ranked.find((x) => x.id === newestId);
      if (d) {
        slides.push({
          id: d.id,
          name: d.name,
          subtitle: guides[d.id]?.subtitle || d.tagline || "",
          image: safeUrl(guides[d.id]?.hero?.image || d.heroImage),
          tag: "最新更新",
        });
        usedIds.add(d.id);
        usedRegions.add(d.region);
      }
    }
    for (const d of ranked) {
      if (slides.length >= 5) break;
      if (usedIds.has(d.id) || usedRegions.has(d.region)) continue;
      const img = safeUrl(guides[d.id]?.hero?.image || d.heroImage);
      if (!img) continue;
      slides.push({ id: d.id, name: d.name, subtitle: guides[d.id]?.subtitle || d.tagline || "", image: img, tag: timeCtx.seasonLabel });
      usedIds.add(d.id);
      usedRegions.add(d.region);
    }
    for (const d of ranked) {
      if (slides.length >= 5) break;
      if (usedIds.has(d.id)) continue;
      const img = safeUrl(guides[d.id]?.hero?.image || d.heroImage);
      if (!img) continue;
      slides.push({ id: d.id, name: d.name, subtitle: guides[d.id]?.subtitle || d.tagline || "", image: img, tag: timeCtx.label });
      usedIds.add(d.id);
    }
    return slides;
  }

  function buildRollingFoodPool(ranked, timeCtx) {
    const pool = [];
    const usedKeys = new Set();
    ranked.forEach((dest) => {
      const g = guides[dest.id];
      const items = g?.foods?.items || [];
      const matching = items.filter((f) => timeCtx.foodRegex.test(`${f.name} ${f.type || ""} ${(f.mustOrder || []).join(" ")} ${f.description || ""}`));
      const pick = matching[0] || items[0];
      if (!pick) return;
      const key = `${dest.id}:${pick.name}`;
      if (usedKeys.has(key)) return;
      usedKeys.add(key);
      pool.push({
        id: dest.id,
        dest,
        g,
        f: pick,
        totalFoods: items.length,
        isSlotMatch: matching.length > 0,
      });
    });
    pool.sort((a, b) => (b.isSlotMatch ? 1 : 0) - (a.isSlotMatch ? 1 : 0));
    return pool.slice(0, 12);
  }

  function renderFoodPageMarkup(slice, timeCtx) {
    const featureFood = slice[0];
    return `
      <div class="food-split-grid rolling-fade">
        ${featureFood ? `
          <article class="food-feature-card" data-open-city="${esc(featureFood.id)}" data-open-tab="foods">
            <img decoding="async" src="${esc(safeUrl(featureFood.f.image || featureFood.g.hero?.image))}" alt="${esc(featureFood.f.name)}" />
            <div class="food-feature-scrim"></div>
            <div class="food-feature-overlay">
              <span class="food-feature-kicker">${esc(timeCtx.foodKicker)} · ${esc(featureFood.g.name)}</span>
              <h3>${esc(shortPlaceName(featureFood.f.name))}</h3>
              <p>${esc(cleanEditorialText(featureFood.f.localVerdict || featureFood.f.description || ""))}</p>
            </div>
          </article>` : ""}
        <div class="food-leaderboard">
          ${slice.map(({ id, dest, g, f, totalFoods }, idx) => `
            <article class="food-leader-row" data-open-city="${esc(id)}" data-open-tab="foods">
              <span class="food-leader-rank">${idx + 1}</span>
              <img class="food-leader-thumb" decoding="async" src="${esc(safeUrl(f.image || g.hero?.image))}" alt="${esc(f.name)}" />
              <div class="food-leader-info">
                <h3>${esc(g.name)} · ${esc(shortPlaceName(f.name))}</h3>
                <p>${esc(cleanEditorialText(f.localVerdict || f.description || ""))}</p>
              </div>
              <div class="food-leader-right">
                <strong>${esc(shortPrice(f.avgPrice))}</strong>
                <span>${dest ? `${cityRating(dest)}分` : "口碑"} · ${totalFoods} 家</span>
              </div>
            </article>`).join("")}
        </div>
      </div>`;
  }

  function renderRoutePageMarkup(slice) {
    return `
      <div class="route-grid-3 rolling-fade">
        ${slice.map(({ id, dest, g, rts, totalStops }) => {
          const coverImg = safeUrl(g.hero?.image || dest?.heroImage);
          return `
            <article class="route-template-card">
              <div class="route-photo-head" data-open-city="${esc(id)}" data-open-tab="routes">
                ${coverImg ? `<img decoding="async" src="${esc(coverImg)}" alt="${esc(g.name)}路线" />` : ""}
                <span class="route-photo-badge">${totalStops} 个站点</span>
              </div>
              <div class="route-photo-body">
                <h3>${esc(g.name)} ${Math.min(3, rts.length)} 日经典线</h3>
                <div class="route-day-list">
                  ${rts.slice(0, 3).map((rt, idx) => `
                    <div class="route-day-item">
                      <strong>第 ${idx + 1} 天</strong>
                      <span>${esc((rt.stops || []).slice(0, 3).map((st) => shortPlaceName(st.place)).join(" · "))}</span>
                    </div>`).join("")}
                </div>
                <div class="route-template-foot">
                  <span class="route-pace-txt">${esc(shortLead(rts[0]?.pace || "地铁与步行衔接", 14))}</span>
                  <button type="button" class="btn-pine btn-sm-com" data-apply-route="${esc(id)}">套用路线</button>
                </div>
              </div>
            </article>`;
        }).join("")}
      </div>`;
  }

  // =========================================================================
  // VIEW 1: 方案 A · Subframe 探索目的地首页（时间与季节驱动 · 自动滚动推荐）
  // =========================================================================
  function renderHomeView(main) {
    cleanupHomeTimers();
    const unlocked = getUnlockedDestinations();
    const s = manifest.stats;
    const timeCtx = getTimeCurationContext();
    const rankedCities = rankDestinationsForTime(unlocked, timeCtx);

    const q = state.homeSearch.trim().toLowerCase();
    const resolvedCols = SEASONAL_COLLECTIONS.map((col) => ({
      ...col,
      availIds: resolveCollectionCityIds(col, unlocked),
    })).filter((c) => c.availIds.length > 0).sort((a, b) => {
      const sa = (a.seasons.includes(timeCtx.seasonKey) ? 3 : 0) + (a.daySlots.includes(timeCtx.daySlot) ? 2 : 0) + ((seededHash(a.id, timeCtx.slotSeed) % 10) / 10);
      const sb = (b.seasons.includes(timeCtx.seasonKey) ? 3 : 0) + (b.daySlots.includes(timeCtx.daySlot) ? 2 : 0) + ((seededHash(b.id, timeCtx.slotSeed) % 10) / 10);
      return sb - sa;
    });

    const activeCol = resolvedCols.find((c) => c.id === state.homeCollection) || null;
    const isFiltering = !!q || state.homeIntent !== "all" || state.homeRegion !== "全部" || !!activeCol;

    // 1. Hero Slides (5 regions, newest changelog city first)
    const heroSlides = buildHomeHeroSlides(rankedCities, timeCtx);
    const heroIdx = ((state.homeHeroIdx % heroSlides.length) + heroSlides.length) % Math.max(1, heroSlides.length);
    const activeHero = heroSlides[heroIdx] || { id: unlocked[0]?.id, name: "山海行纪", subtitle: "", image: "", tag: timeCtx.seasonLabel };

    // 2. Live RSI Evolution Ticker (latest 6 changelog entries)
    const tickerItems = (manifest.changelog || []).slice(0, 6).map((c) => ({
      cityId: c.cityId,
      cityName: c.cityName || guides[c.cityId]?.name || "",
      stage: shortLead(String(c.stage || "内容迭代").replace(/^Round-\d+\s*/, ""), 18),
      date: String(c.date || "").slice(0, 10),
    })).filter((x) => x.cityId && guides[x.cityId]);
    const tickerIdx = tickerItems.length ? ((state.homeTickerIdx % tickerItems.length) + tickerItems.length) % tickerItems.length : 0;

    // 3. Rolling Destination Pages (4 cities/page x up to 4 pages = 16 cities)
    const rollingDestPool = rankedCities.slice(0, Math.min(16, rankedCities.length));
    const destPageCount = Math.max(1, Math.ceil(rollingDestPool.length / 4));
    const destPage = ((state.homeDestPage % destPageCount) + destPageCount) % destPageCount;

    let shelfCities = isFiltering
      ? rankedCities.filter((d) => {
          if (activeCol && !activeCol.availIds.includes(d.id)) return false;
          if (state.homeRegion !== "全部" && d.region !== state.homeRegion) return false;
          if (!matchesIntent(d, state.homeIntent)) return false;
          if (q && !citySearchText(d).includes(q)) return false;
          return true;
        })
      : state.homeExpandedAll
      ? rankedCities
      : rollingDestPool.slice(destPage * 4, destPage * 4 + 4);

    // 4. Rolling Route Pages (3 routes/page x up to 3 pages = 9 cities)
    const routePool = rankedCities
      .map((dest) => {
        const g = guides[dest.id];
        const rts = g?.itineraries?.routes || [];
        if (!rts.length) return null;
        return { id: dest.id, dest, g, rts, totalStops: rts.reduce((n, r) => n + (r.stops?.length || 0), 0) };
      })
      .filter(Boolean)
      .slice(0, 9);
    const routePageCount = Math.max(1, Math.ceil(routePool.length / 3));
    const routePage = ((state.homeRoutePage % routePageCount) + routePageCount) % routePageCount;

    // 5. Rolling Time-of-Day Food Leaderboard (4 shops/page x up to 3 pages = 12 shops)
    const foodPool = buildRollingFoodPool(rankedCities, timeCtx);
    const foodPageCount = Math.max(1, Math.ceil(foodPool.length / 4));
    const foodPage = ((state.homeFoodPage % foodPageCount) + foodPageCount) % foodPageCount;

    const renderTickerHtml = (idx) => {
      const it = tickerItems[idx];
      if (!it) return "";
      return `
        <button type="button" class="ticker-content rolling-fade" data-open-city="${esc(it.cityId)}">
          <span class="ticker-city">${esc(it.cityName)}</span>
          <span class="ticker-text">${esc(it.stage)}</span>
          <span class="ticker-date">${esc(it.date)}</span>
        </button>`;
    };

    main.innerHTML = `
      <div class="hero-outer" id="homeHeroZone">
        <section class="hero-subframe-card">
          <div class="hero-bg-layer" id="heroBgLayer">
            ${heroSlides.map((sl, i) => `<img class="hero-bg-img ${i === heroIdx ? "is-active" : ""}" src="${esc(sl.image)}" alt="${esc(sl.name)}实景" />`).join("")}
          </div>
          <div class="hero-bg-scrim"></div>
          <div class="hero-inner-left">
            <span class="hero-time-eyebrow">${esc(timeCtx.seasonLabel)} · ${esc(timeCtx.label)} · ${esc(timeCtx.heroHint)}</span>
            <h1>去哪开启下一段山海？</h1>
            <p class="hero-sub">中国大陆与港澳 ${s.unlockedCount} 城实地旅行指南 · 每时段自动轮换当季灵感与最新更新</p>
            <form class="hero-search-bar" id="homeSearchForm">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/>
              </svg>
              <input type="search" id="homeSearchInput" value="${esc(state.homeSearch)}" placeholder="搜索目的地、景点、老店…" />
              <button type="submit" class="btn-persimmon">开始探索</button>
            </form>
            <div class="hero-intent-row">
              ${[
                ["all", "当季精选"],
                ["snow", "冰雪与暖冬"],
                ["weekend", "周末高铁 2 日"],
                ["history", "古都人文"],
                ["food", "地道寻味"],
                ["hkmo", "港澳直达"],
              ].map(([k, lbl]) => `<button type="button" class="intent-pill ${state.homeIntent === k ? "active" : ""}" data-intent="${k}">${lbl}</button>`).join("")}
            </div>
          </div>

          <div class="hero-scene-bar" id="heroScenePill">
            <button type="button" class="hero-scene-link" id="heroSceneJumpBtn" data-open-city="${esc(activeHero.id)}">
              <span class="hero-scene-tag">${esc(activeHero.tag)}</span>
              <strong>${esc(activeHero.name)}</strong>
              <span class="hero-scene-sub">${esc(shortLead(activeHero.subtitle, 14))} →</span>
            </button>
            <div class="hero-scene-controls">
              <button type="button" class="hero-dot-nav" id="heroPrevBtn" aria-label="上一张封面">${SVG_CHEV_L}</button>
              <div class="hero-dots" id="heroDots">
                ${heroSlides.map((_, i) => `<button type="button" class="hero-dot ${i === heroIdx ? "active" : ""}" data-hero-dot="${i}" aria-label="切换第 ${i + 1} 张封面"></button>`).join("")}
              </div>
              <button type="button" class="hero-dot-nav" id="heroNextBtn" aria-label="下一张封面">${SVG_CHEV_R}</button>
            </div>
          </div>
        </section>
      </div>

      ${tickerItems.length ? `
        <div class="ticker-outer" id="homeTickerZone">
          <div class="home-live-ticker">
            <span class="ticker-badge"><i class="live-pulse-dot"></i>实时更新</span>
            <div class="ticker-slot" id="homeTickerSlot">${renderTickerHtml(tickerIdx)}</div>
            <div class="carousel-nav-group">
              <button type="button" class="carousel-btn" id="tickerPrevBtn" aria-label="上一条更新">${SVG_CHEV_L}</button>
              <button type="button" class="carousel-btn" id="tickerNextBtn" aria-label="下一条更新">${SVG_CHEV_R}</button>
              <button type="button" class="section-more-btn ticker-log-link" data-nav="overview">全部日志</button>
            </div>
          </div>
        </div>` : ""}

      <section class="section-wrap" id="homeColZone">
        <div class="section-head-com">
          <div>
            <h2>当季主题合集</h2>
            <p>${esc(timeCtx.seasonLabel)} · 已按当前季节与时段排序（${resolvedCols.length} 组专题横向滑动）</p>
          </div>
          <div class="carousel-head-actions">
            ${activeCol ? `<button type="button" class="section-more-btn" id="clearColTopBtn">显示全部专题</button>` : ""}
            <div class="carousel-nav-group">
              <button type="button" class="carousel-btn" id="colPrevBtn" aria-label="向左浏览专题">${SVG_CHEV_L}</button>
              <button type="button" class="carousel-btn" id="colNextBtn" aria-label="向右浏览专题">${SVG_CHEV_R}</button>
            </div>
          </div>
        </div>
        <div class="collection-carousel-track" id="homeColTrack">
          ${resolvedCols.map((col) => {
            const cover = safeUrl(guides[col.coverCity]?.hero?.image || guides[col.availIds[0]]?.hero?.image);
            const isActive = state.homeCollection === col.id;
            return `
              <article class="collection-card ${isActive ? "active" : ""}" data-select-collection="${esc(col.id)}">
                <div class="collection-media">
                  ${cover ? `<img loading="lazy" decoding="async" src="${esc(cover)}" alt="${esc(col.title)}" />` : ""}
                  <div class="collection-media-scrim"></div>
                  <span class="collection-kicker">${esc(col.kicker)}</span>
                  <span class="collection-count">${col.availIds.length} 座城市</span>
                </div>
                <div class="collection-body">
                  <h3>${esc(col.title)}</h3>
                  <p>${esc(col.desc)}</p>
                  <div class="collection-chip-row">
                    ${col.availIds.slice(0, 3).map((cid) => `<button type="button" class="collection-city-chip" data-open-city="${esc(cid)}">${esc(guides[cid].name)}</button>`).join("")}
                  </div>
                </div>
              </article>`;
          }).join("")}
        </div>
      </section>

      <section class="section-wrap" id="homeDestShelf">
        ${isFiltering ? `
          <div class="inline-search-results">
            <span>${activeCol ? `当前专题：<strong>${esc(activeCol.title)}</strong> · ` : ""}匹配 <strong>${shelfCities.length}</strong> 座城市${q ? `（${esc(state.homeSearch)}）` : ""}</span>
            <button type="button" class="btn-secondary-com btn-sm-com" id="clearHomeFilterBtn">清除筛选</button>
          </div>` : ""}
        <div class="section-head-com">
          <div>
            <h2>${isFiltering ? "匹配的目的地" : "当季热推目的地"}</h2>
            <p>${isFiltering ? "已按当前筛选与季节评分排序" : `${esc(timeCtx.seasonLabel)} · ${esc(timeCtx.label)} · 自动轮换 ${rollingDestPool.length} 座当季城市`}</p>
          </div>
          <div class="carousel-head-actions">
            ${!isFiltering && !state.homeExpandedAll && destPageCount > 1 ? `
              <span class="carousel-page-pill" id="homeDestPageMeta">${destPage + 1} / ${destPageCount}</span>
              <div class="carousel-nav-group">
                <button type="button" class="carousel-btn" id="destPrevBtn" aria-label="上一批城市">${SVG_CHEV_L}</button>
                <button type="button" class="carousel-btn" id="destNextBtn" aria-label="下一批城市">${SVG_CHEV_R}</button>
                <button type="button" class="carousel-btn text-btn inline-icon" id="destShuffleBtn">${SVG_SHUFFLE}<span>换一批</span></button>
              </div>` : ""}
            <button type="button" class="section-more-btn" id="toggleAllHomeCitiesBtn">${state.homeExpandedAll ? "收起至轮播" : `查看全部 ${unlocked.length} 城`}</button>
            <button type="button" class="section-more-btn" data-nav="workbench">出行决策台 →</button>
          </div>
        </div>
        ${(state.homeExpandedAll || isFiltering) ? `
          <div class="home-region-pills">
            ${["全部", ...(manifest.regions || [])].map((r) =>
              `<button type="button" class="wb-pill ${state.homeRegion === r ? "active" : ""}" data-home-region="${esc(r)}">${esc(r)}</button>`
            ).join("")}
          </div>` : ""}
        <div id="homeDestViewport">
          ${shelfCities.length
            ? `<div class="dest-grid-4 rolling-fade">${shelfCities.map(renderDestCard).join("")}</div>`
            : `<div class="empty-state-com">未找到匹配城市，请清除筛选或前往出行决策台查看全部 ${unlocked.length} 座城市。</div>`}
        </div>
      </section>

      <section class="section-wrap" id="homeRouteZone">
        <div class="section-head-com">
          <div>
            <h2>热门成熟路线</h2>
            <p>站点、交通与用餐节奏已按顺路原则排好，定时轮换不同城市动线</p>
          </div>
          <div class="carousel-head-actions">
            ${routePageCount > 1 ? `
              <span class="carousel-page-pill" id="homeRoutePageMeta">${routePage + 1} / ${routePageCount}</span>
              <div class="carousel-nav-group">
                <button type="button" class="carousel-btn" id="routePrevBtn" aria-label="上一组路线">${SVG_CHEV_L}</button>
                <button type="button" class="carousel-btn" id="routeNextBtn" aria-label="下一组路线">${SVG_CHEV_R}</button>
              </div>` : ""}
            <button type="button" class="section-more-btn" data-nav="routes">全部路线 →</button>
          </div>
        </div>
        <div id="homeRouteViewport">
          ${renderRoutePageMarkup(routePool.slice(routePage * 3, routePage * 3 + 3))}
        </div>
      </section>

      <section class="section-wrap" id="homeFoodZone">
        <div class="section-head-com">
          <div>
            <h2>本地老字号风味榜</h2>
            <p>${esc(timeCtx.foodKicker)} · 共收录 ${s.totalFoods} 家口碑老铺</p>
          </div>
          <div class="carousel-head-actions">
            ${foodPageCount > 1 ? `
              <span class="carousel-page-pill" id="homeFoodPageMeta">${foodPage + 1} / ${foodPageCount}</span>
              <div class="carousel-nav-group">
                <button type="button" class="carousel-btn" id="foodPrevBtn" aria-label="上一组风味">${SVG_CHEV_L}</button>
                <button type="button" class="carousel-btn" id="foodNextBtn" aria-label="下一组风味">${SVG_CHEV_R}</button>
              </div>` : ""}
            <button type="button" class="section-more-btn" data-nav="food">查看全部 →</button>
          </div>
        </div>
        <div id="homeFoodViewport">
          ${renderFoodPageMarkup(foodPool.slice(foodPage * 4, foodPage * 4 + 4), timeCtx)}
        </div>

        <div class="app-banner">
          <div>
            <div class="app-banner-kicker">离线随行 · yuyouji.app</div>
            <h2>瑜游记 App · 高铁飞行离线随时看</h2>
            <p>路线、机位与老店营业时段提前缓存在手机里，无信号也能顺畅查阅。</p>
            <div class="app-banner-actions">
              <button type="button" class="app-banner-btn" data-open-install>iOS 版安装</button>
              <button type="button" class="app-banner-btn persimmon" data-open-install>安卓 APK 下载</button>
            </div>
          </div>
          <button type="button" class="app-banner-qr" data-open-install aria-label="打开 App 下载说明">
            ${renderMiniQrSvg()}
            <div style="text-align:left;">
              <strong>扫码 / 点击下载</strong>
              <span>iOS 与安卓通用</span>
            </div>
          </button>
        </div>
      </section>
    `;

    // Targeted partial updaters (NEVER re-render main.innerHTML on timer ticks!)
    const applyHeroSlide = (nextIdx) => {
      if (!heroSlides.length) return;
      state.homeHeroIdx = ((nextIdx % heroSlides.length) + heroSlides.length) % heroSlides.length;
      const sl = heroSlides[state.homeHeroIdx];
      main.querySelectorAll("#heroBgLayer .hero-bg-img").forEach((img, i) => img.classList.toggle("is-active", i === state.homeHeroIdx));
      main.querySelectorAll("#heroDots .hero-dot").forEach((d, i) => d.classList.toggle("active", i === state.homeHeroIdx));
      const jump = main.querySelector("#heroSceneJumpBtn");
      if (jump && sl) {
        jump.dataset.openCity = sl.id;
        jump.innerHTML = `<span class="hero-scene-tag">${esc(sl.tag)}</span><strong>${esc(sl.name)}</strong><span class="hero-scene-sub">${esc(shortLead(sl.subtitle, 14))} →</span>`;
      }
    };

    const applyTickerSlide = (nextIdx) => {
      if (!tickerItems.length) return;
      state.homeTickerIdx = ((nextIdx % tickerItems.length) + tickerItems.length) % tickerItems.length;
      const slot = main.querySelector("#homeTickerSlot");
      if (!slot) return;
      slot.innerHTML = renderTickerHtml(state.homeTickerIdx);
      bindCommonActions(slot);
    };

    const applyDestPage = (nextPage) => {
      if (isFiltering || state.homeExpandedAll || destPageCount <= 1) return;
      state.homeDestPage = ((nextPage % destPageCount) + destPageCount) % destPageCount;
      const vp = main.querySelector("#homeDestViewport");
      const meta = main.querySelector("#homeDestPageMeta");
      if (!vp) return;
      const slice = rollingDestPool.slice(state.homeDestPage * 4, state.homeDestPage * 4 + 4);
      vp.innerHTML = `<div class="dest-grid-4 rolling-fade">${slice.map(renderDestCard).join("")}</div>`;
      if (meta) meta.textContent = `${state.homeDestPage + 1} / ${destPageCount}`;
      bindCommonActions(vp);
    };

    const applyRoutePage = (nextPage) => {
      if (routePageCount <= 1) return;
      state.homeRoutePage = ((nextPage % routePageCount) + routePageCount) % routePageCount;
      const vp = main.querySelector("#homeRouteViewport");
      const meta = main.querySelector("#homeRoutePageMeta");
      if (!vp) return;
      vp.innerHTML = renderRoutePageMarkup(routePool.slice(state.homeRoutePage * 3, state.homeRoutePage * 3 + 3));
      if (meta) meta.textContent = `${state.homeRoutePage + 1} / ${routePageCount}`;
      bindCommonActions(vp);
    };

    const applyFoodPage = (nextPage) => {
      if (foodPageCount <= 1) return;
      state.homeFoodPage = ((nextPage % foodPageCount) + foodPageCount) % foodPageCount;
      const vp = main.querySelector("#homeFoodViewport");
      const meta = main.querySelector("#homeFoodPageMeta");
      if (!vp) return;
      vp.innerHTML = renderFoodPageMarkup(foodPool.slice(state.homeFoodPage * 4, state.homeFoodPage * 4 + 4), timeCtx);
      if (meta) meta.textContent = `${state.homeFoodPage + 1} / ${foodPageCount}`;
      bindCommonActions(vp);
    };

    // Wire Horizontal Scroll-Snap Collections Track
    const colTrack = main.querySelector("#homeColTrack");
    const scrollColTrack = (dir) => {
      if (!colTrack) return;
      const step = Math.max(280, Math.round(colTrack.clientWidth * 0.72));
      const maxScroll = Math.max(0, colTrack.scrollWidth - colTrack.clientWidth);
      if (dir > 0 && colTrack.scrollLeft >= maxScroll - 8) {
        colTrack.scrollTo({ left: 0, behavior: "smooth" });
      } else if (dir < 0 && colTrack.scrollLeft <= 8) {
        colTrack.scrollTo({ left: maxScroll, behavior: "smooth" });
      } else {
        colTrack.scrollTo({ left: Math.max(0, Math.min(maxScroll, colTrack.scrollLeft + dir * step)), behavior: "smooth" });
      }
    };

    // Wire Manual Controls
    main.querySelector("#heroPrevBtn")?.addEventListener("click", () => applyHeroSlide(state.homeHeroIdx - 1));
    main.querySelector("#heroNextBtn")?.addEventListener("click", () => applyHeroSlide(state.homeHeroIdx + 1));
    main.querySelectorAll("[data-hero-dot]").forEach((dot) => dot.addEventListener("click", () => applyHeroSlide(Number(dot.dataset.heroDot))));
    main.querySelector("#tickerPrevBtn")?.addEventListener("click", () => applyTickerSlide(state.homeTickerIdx - 1));
    main.querySelector("#tickerNextBtn")?.addEventListener("click", () => applyTickerSlide(state.homeTickerIdx + 1));
    main.querySelector("#colPrevBtn")?.addEventListener("click", () => scrollColTrack(-1));
    main.querySelector("#colNextBtn")?.addEventListener("click", () => scrollColTrack(1));
    main.querySelector("#destPrevBtn")?.addEventListener("click", () => applyDestPage(state.homeDestPage - 1));
    main.querySelector("#destNextBtn")?.addEventListener("click", () => applyDestPage(state.homeDestPage + 1));
    main.querySelector("#destShuffleBtn")?.addEventListener("click", () => applyDestPage(state.homeDestPage + 1));
    main.querySelector("#routePrevBtn")?.addEventListener("click", () => applyRoutePage(state.homeRoutePage - 1));
    main.querySelector("#routeNextBtn")?.addEventListener("click", () => applyRoutePage(state.homeRoutePage + 1));
    main.querySelector("#foodPrevBtn")?.addEventListener("click", () => applyFoodPage(state.homeFoodPage - 1));
    main.querySelector("#foodNextBtn")?.addEventListener("click", () => applyFoodPage(state.homeFoodPage + 1));

    // Wire Search, Intent & Collection Filter
    main.querySelector("#homeSearchForm")?.addEventListener("submit", (e) => {
      e.preventDefault();
      state.homeSearch = main.querySelector("#homeSearchInput").value;
      renderHomeView(main);
    });
    main.querySelector("#clearHomeFilterBtn")?.addEventListener("click", () => {
      state.homeSearch = ""; state.homeIntent = "all"; state.homeRegion = "全部"; state.homeCollection = "";
      renderHomeView(main);
    });
    main.querySelector("#clearColTopBtn")?.addEventListener("click", () => {
      state.homeCollection = "";
      renderHomeView(main);
    });
    main.querySelectorAll("[data-select-collection]").forEach((card) =>
      card.addEventListener("click", (e) => {
        if (e.target.closest("[data-open-city]")) return;
        const cid = card.dataset.selectCollection;
        state.homeCollection = state.homeCollection === cid ? "" : cid;
        renderHomeView(main);
        main.querySelector("#homeDestShelf")?.scrollIntoView({ behavior: "smooth", block: "start" });
      })
    );
    main.querySelector("#toggleAllHomeCitiesBtn")?.addEventListener("click", () => {
      state.homeExpandedAll = !state.homeExpandedAll;
      renderHomeView(main);
    });
    main.querySelectorAll("[data-home-region]").forEach((btn) =>
      btn.addEventListener("click", () => { state.homeRegion = btn.dataset.homeRegion; renderHomeView(main); })
    );
    main.querySelectorAll("[data-intent]").forEach((btn) =>
      btn.addEventListener("click", () => { state.homeIntent = btn.dataset.intent; renderHomeView(main); })
    );
    bindCommonActions(main);

    // Pause-on-hover/touch zones & staggered auto-roll timers
    bindPauseZone(main.querySelector("#homeHeroZone"), "hero");
    bindPauseZone(main.querySelector("#homeTickerZone"), "ticker");
    bindPauseZone(main.querySelector("#homeColZone"), "cols");
    bindPauseZone(main.querySelector("#homeDestShelf"), "dest");
    bindPauseZone(main.querySelector("#homeRouteZone"), "route");
    bindPauseZone(main.querySelector("#homeFoodZone"), "food");

    if (heroSlides.length > 1) registerHomeTimer(() => applyHeroSlide(state.homeHeroIdx + 1), 6500, "hero");
    if (tickerItems.length > 1) registerHomeTimer(() => applyTickerSlide(state.homeTickerIdx + 1), 4800, "ticker");
    if (resolvedCols.length > 3) registerHomeTimer(() => scrollColTrack(1), 7500, "cols");
    if (!isFiltering && !state.homeExpandedAll && destPageCount > 1) registerHomeTimer(() => applyDestPage(state.homeDestPage + 1), 8500, "dest");
    if (routePageCount > 1) registerHomeTimer(() => applyRoutePage(state.homeRoutePage + 1), 9500, "route");
    if (foodPageCount > 1) registerHomeTimer(() => applyFoodPage(state.homeFoodPage + 1), 10500, "food");
  }

  // =========================================================================
  // VIEW 2: 方案 B · Google Stitch 出行决策工作台
  // =========================================================================
  function renderWorkbenchView(main) {
    const unlocked = getUnlockedDestinations();
    const filtered = unlocked.filter((d) => {
      if (state.wbRegion !== "全部" && d.region !== state.wbRegion) return false;
      if (state.wbDays !== "all" && !parseDaysBucket(d).has(state.wbDays)) return false;
      const minB = parseMinBudget(d);
      if (state.wbBudget === "low" && minB > 420) return false;
      if (state.wbBudget === "mid" && (minB > 780 || parseAvgBudget(d) < 350)) return false;
      if (state.wbBudget === "high" && parseAvgBudget(d) < 700) return false;
      if (!matchesSeason(d, state.wbSeason)) return false;
      return true;
    });

    if (!filtered.some((d) => d.id === state.wbSelectedId)) {
      state.wbSelectedId = filtered[0]?.id || unlocked[0]?.id || "suzhou";
    }
    const selDestObj = unlocked.find((d) => d.id === state.wbSelectedId) || unlocked[0];
    const selCity = guides[state.wbSelectedId] || guides[unlocked[0]?.id];
    const selRoutes = selCity?.itineraries?.routes || [];

    const proj = (lat, lng) => {
      const x = 36 + ((lng - 75) / (132 - 75)) * 288;
      const y = 26 + ((51 - lat) / (51 - 19)) * 188;
      return [Math.max(20, Math.min(340, x)), Math.max(20, Math.min(220, y))];
    };
    const [sx, sy] = proj(selCity?.geo?.lat || 31.3, selCity?.geo?.lng || 120.6);
    const pinMap = new Map();
    (filtered.length ? filtered : unlocked).slice(0, 14).forEach((p) => { if (p.id !== selDestObj?.id) pinMap.set(p.id, p); });
    if (selDestObj) pinMap.set(selDestObj.id, selDestObj);
    const pinCities = Array.from(pinMap.values());
    const keyLabels = new Set([state.wbSelectedId, "beijing", "xian", "harbin", "hong-kong", "chengdu", "lhasa", "xiamen", "kashgar"]);

    main.innerHTML = `
      <div class="wb-page">
        <section class="wb-filter-panel">
          <div class="wb-panel-head">
            <div>
              <h1>出行决策工作台</h1>
              <p>按天数、预算、区域与气候对比 ${unlocked.length} 座已上线城市</p>
            </div>
            <div class="wb-panel-actions">
              <span class="badge-soft-jade">已匹配 ${filtered.length} 座城市</span>
              <button type="button" class="btn-secondary-com btn-sm-com" id="wbResetBtn">重置条件</button>
            </div>
          </div>

          <div class="wb-filters-grid">
            <div class="wb-filter-group">
              <span class="wb-filter-label">出行天数</span>
              <div class="wb-pill-row">
                ${[["all", "不限"], ["1-2", "1–2 天"], ["3-4", "3–4 天"], ["5+", "5 天+"]].map(([k, l]) =>
                  `<button type="button" class="wb-pill ${state.wbDays === k ? "active" : ""}" data-wb-days="${k}">${l}</button>`).join("")}
              </div>
            </div>
            <div class="wb-filter-group">
              <span class="wb-filter-label">日均预算区间</span>
              <div class="wb-pill-row">
                ${[["all", "不限"], ["low", "¥400 内"], ["mid", "¥400–800"], ["high", "¥800+"]].map(([k, l]) =>
                  `<button type="button" class="wb-pill ${state.wbBudget === k ? "active" : ""}" data-wb-budget="${k}">${l}</button>`).join("")}
              </div>
            </div>
            <div class="wb-filter-group">
              <span class="wb-filter-label">八大区域</span>
              <select class="wb-select" id="wbRegionSelect" aria-label="选择区域">
                <option value="全部">全部区域（${unlocked.length} 城）</option>
                ${(manifest.regions || []).map((r) => `<option value="${esc(r)}" ${state.wbRegion === r ? "selected" : ""}>${esc(r)}</option>`).join("")}
              </select>
            </div>
            <div class="wb-filter-group">
              <span class="wb-filter-label">当季适宜度</span>
              <div class="wb-pill-row">
                ${[["all", "全部"], ["winter", "当季最佳"], ["warm", "避寒暖冬"], ["snow", "冰雪限定"]].map(([k, l]) =>
                  `<button type="button" class="wb-pill soft ${state.wbSeason === k ? "active" : ""}" data-wb-season="${k}">${l}</button>`).join("")}
              </div>
            </div>
          </div>
        </section>

        <section class="wb-workspace">
          <div class="wb-cards-grid">
            ${filtered.length
              ? filtered.map((d) => {
                  const g = guides[d.id];
                  const img = safeUrl(d.heroImage || g?.hero?.image);
                  const top3 = (g?.landmarks?.items || []).slice(0, 3);
                  const avg = parseAvgBudget(d);
                  const isSel = d.id === state.wbSelectedId;
                  const wTxt = state.weatherCache[d.id] || fallbackWeatherText(d.id);
                  return `
                    <article class="wb-city-card ${isSel ? "selected" : ""}" data-wb-select="${esc(d.id)}">
                      <div class="wb-city-head">
                        <img class="wb-thumb" loading="lazy" decoding="async" src="${esc(img)}" alt="${esc(d.name)}" />
                        <div class="wb-title-col">
                          <div class="wb-title-line">
                            <h3>${esc(d.name)}</h3>
                            <span class="rating-text">★ ${cityRating(d)}</span>
                          </div>
                          <div class="wb-sub-meta">${esc(d.region)} · 建议 ${esc(d.daysShort || "2–3 天")}</div>
                        </div>
                        <span class="wb-weather-pill" data-weather-badge="${esc(d.id)}">${esc(wTxt)}</span>
                      </div>
                      <div class="wb-highlights">
                        <div class="wb-highlights-title">Top 3 必去亮点</div>
                        <div class="wb-dot-list">
                          ${top3.map((lm) => `<div class="wb-dot-item"><span>${esc(shortPlaceName(lm.name))}</span></div>`).join("")}
                        </div>
                      </div>
                      <div class="wb-card-foot">
                        <div>
                          <div class="wb-budget-label">参考日均预算</div>
                          <div class="wb-budget-num">¥${avg} <small style="font-family:var(--font-sans);font-size:12px;font-weight:400;color:var(--ink-muted)">/ 天</small></div>
                        </div>
                        <div style="display:flex;gap:6px;align-items:center;">
                          <button type="button" class="btn-secondary-com btn-sm-com" data-open-city="${esc(d.id)}">看攻略</button>
                          <button type="button" class="btn-pine btn-sm-com" data-apply-route="${esc(d.id)}">+ 创建行程</button>
                        </div>
                      </div>
                    </article>`;
                }).join("")
              : `<div class="empty-state-com" style="grid-column:1/-1;">当前筛选下暂无匹配城市，请点击右上角重置条件。</div>`}
          </div>

          <aside class="wb-preview-card">
            <div class="wb-preview-head">
              <h3>区域足迹与路线预览</h3>
              <span>点击城市切换</span>
            </div>
            <div class="wb-map-box">
              <svg class="wb-map-svg" viewBox="0 0 360 240" role="img" aria-label="城市坐标分布图">
                <defs>
                  <pattern id="latlngGrid" width="36" height="36" patternUnits="userSpaceOnUse">
                    <path d="M 36 0 L 0 0 0 36" fill="none" stroke="#e2dcd0" stroke-width="0.7" />
                  </pattern>
                </defs>
                <rect width="360" height="240" fill="#f6f4ee"/>
                <rect width="360" height="240" fill="url(#latlngGrid)"/>
                <text x="14" y="20" font-size="9.5" fill="#71717a" font-family="ui-monospace, monospace">${(selCity?.geo?.lat || 31.3).toFixed(2)}°N · ${(selCity?.geo?.lng || 120.6).toFixed(2)}°E</text>
                <g transform="translate(334,26)">
                  <circle cx="0" cy="0" r="12" fill="rgba(255,255,255,0.88)" stroke="#d4cdc0" stroke-width="1"/>
                  <polygon points="0,-8 3,1 0,-1 -3,1" fill="#0f3d33"/>
                  <polygon points="0,8 3,1 0,3 -3,1" fill="#a8a29e"/>
                  <text x="0" y="-14" text-anchor="middle" font-size="7.5" font-weight="700" fill="#0f3d33">N</text>
                </g>
                <path d="M46,108 Q80,55 155,62 T290,46 Q315,72 288,118 T242,196 Q190,214 140,192 T58,150 Z" fill="#e6f0ec" stroke="#b9cec6" stroke-width="1.2"/>
                ${pinCities.slice(0, 6).map((p) => {
                  const [px, py] = proj(p.geo?.lat || 31, p.geo?.lng || 120);
                  if (p.id === selCity.id) return "";
                  return `<line x1="${sx}" y1="${sy}" x2="${px}" y2="${py}" stroke="#8fb3a8" stroke-width="0.9" stroke-dasharray="3 3" opacity="0.65"/>`;
                }).join("")}
                ${pinCities.map((p) => {
                  const [px, py] = proj(p.geo?.lat || 31, p.geo?.lng || 120);
                  const active = p.id === selCity.id;
                  return `
                    <g class="wb-map-pin" data-wb-select="${esc(p.id)}">
                      ${active ? `<circle cx="${px}" cy="${py}" r="11" fill="rgba(200,90,50,0.2)"/>` : ""}
                      <circle cx="${px}" cy="${py}" r="${active ? 5.5 : 3.5}" fill="${active ? "#c85a32" : "#0f3d33"}" stroke="#fff" stroke-width="1.5"/>
                      ${active ? (() => {
                        const labelText = `${p.name} · 已选`;
                        const boxW = Math.ceil(Array.from(labelText).reduce((w, ch) => w + (/[^\x00-\xff]/.test(ch) ? 10.6 : 5.4), 18));
                        const flipLeft = px + 8 + boxW > 350;
                        const rx = Math.max(6, Math.min(354 - boxW, flipLeft ? px - 8 - boxW : px + 8));
                        return `<rect x="${rx}" y="${py - 10}" width="${boxW}" height="19" rx="9.5" fill="#0f3d33"/>
                        <text x="${rx + 9}" y="${py + 3.2}" font-size="10" font-weight="600" fill="#fff">${esc(labelText)}</text>`;
                      })()
                        : keyLabels.has(p.id) ? `<text x="${px > 300 ? px - 6 : px + 6}" y="${py + 3}" text-anchor="${px > 300 ? "end" : "start"}" font-size="9.5" fill="#3f3f46">${esc(p.name)}</text>` : ""}
                    </g>`;
                }).join("")}
              </svg>
            </div>
            <div class="wb-route-box">
              <h4>${esc(selCity.name)} · ${Math.min(3, selRoutes.length || 1)} 日经典动线预览 <span>${selRoutes.reduce((n, r) => n + (r.stops?.length || 0), 0)} 站</span></h4>
              <div class="wb-stitch-rows">
                ${selRoutes.slice(0, 3).map((rt, i) => `
                  <div class="wb-stitch-row">
                    <strong>Day ${i + 1}</strong>
                    <span>${esc((rt.stops || []).slice(0, 3).map((x) => shortPlaceName(x.place)).join(" → "))}</span>
                  </div>`).join("")}
              </div>
              <button type="button" class="btn-pine btn-block" data-open-city="${esc(selCity.id)}">查看${esc(selCity.name)}完整攻略并套用</button>
            </div>
          </aside>
        </section>
      </div>
    `;

    main.querySelectorAll("[data-wb-days]").forEach((btn) => btn.addEventListener("click", () => { state.wbDays = btn.dataset.wbDays; renderWorkbenchView(main); }));
    main.querySelectorAll("[data-wb-budget]").forEach((btn) => btn.addEventListener("click", () => { state.wbBudget = btn.dataset.wbBudget; renderWorkbenchView(main); }));
    main.querySelectorAll("[data-wb-season]").forEach((btn) => btn.addEventListener("click", () => { state.wbSeason = btn.dataset.wbSeason; renderWorkbenchView(main); }));
    main.querySelector("#wbRegionSelect")?.addEventListener("change", (e) => { state.wbRegion = e.target.value; renderWorkbenchView(main); });
    main.querySelector("#wbResetBtn")?.addEventListener("click", () => { state.wbDays = "all"; state.wbBudget = "all"; state.wbRegion = "全部"; state.wbSeason = "all"; renderWorkbenchView(main); });
    main.querySelectorAll("[data-wb-select]").forEach((el) => el.addEventListener("click", (e) => { if (e.target.closest("button")) return; state.wbSelectedId = el.dataset.wbSelect; renderWorkbenchView(main); }));
    bindCommonActions(main);

    filtered.slice(0, 6).forEach(async (d) => {
      if (state.weatherCache[d.id]) return;
      const w = await fetchQuickWeatherBadge(d.id);
      if (w) { const badge = main.querySelector(`[data-weather-badge="${d.id}"]`); if (badge) badge.textContent = w; }
    });
  }

  // =========================================================================
  // VIEW 3: 漫游路线库（Subframe 封面头图路线卡）
  // =========================================================================
  function renderRoutesView(main) {
    const unlocked = getUnlockedDestinations();
    const list = state.routeRegion === "全部" ? unlocked : unlocked.filter((d) => d.region === state.routeRegion);
    main.innerHTML = `
      <div class="wb-page">
        <div class="section-head-com">
          <div>
            <h2>热门成熟路线库</h2>
            <p>${unlocked.length} 座城市的实地动线模版，套用后可在行程单中自由调整</p>
          </div>
          <select class="wb-select" id="routeRegionFilter">
            <option value="全部">全部区域</option>
            ${(manifest.regions || []).map((r) => `<option value="${esc(r)}" ${state.routeRegion === r ? "selected" : ""}>${esc(r)}</option>`).join("")}
          </select>
        </div>
        <div class="route-grid-3">
          ${list.map((d) => {
            const g = guides[d.id];
            const rts = g?.itineraries?.routes || [];
            if (!rts.length) return "";
            const totalStops = rts.reduce((n, r) => n + (r.stops?.length || 0), 0);
            const coverImg = safeUrl(g.hero?.image || d.heroImage);
            return `
              <article class="route-template-card">
                <div class="route-photo-head" data-open-city="${esc(d.id)}" data-open-tab="routes">
                  ${coverImg ? `<img loading="lazy" decoding="async" src="${esc(coverImg)}" alt="${esc(d.name)}路线" />` : ""}
                  <span class="route-photo-badge">${totalStops} 个站点</span>
                </div>
                <div class="route-photo-body">
                  <h3>${esc(d.name)} · ${rts.length} 日经典动线</h3>
                  <div class="route-day-list">
                    ${rts.slice(0, 3).map((rt, idx) => `
                      <div class="route-day-item">
                        <strong>第 ${idx + 1} 天</strong>
                        <span>${esc((rt.stops || []).slice(0, 3).map((x) => shortPlaceName(x.place)).join(" · "))}</span>
                      </div>`).join("")}
                  </div>
                  <div class="route-template-foot">
                    <button type="button" class="section-more-btn" data-open-city="${esc(d.id)}" data-open-tab="routes">查看详情</button>
                    <button type="button" class="btn-pine btn-sm-com" data-apply-route="${esc(d.id)}">套用路线</button>
                  </div>
                </div>
              </article>`;
          }).join("")}
        </div>
      </div>`;
    main.querySelector("#routeRegionFilter")?.addEventListener("change", (e) => { state.routeRegion = e.target.value; renderRoutesView(main); });
    bindCommonActions(main);
  }

  // =========================================================================
  // Place / Food Clean Detail Modal (Replaces noisy card inline <details>)
  // =========================================================================
  function buildPlatformLinksHtml(cityName, itemName, region, isFood) {
    const q = encodeURIComponent(`${cityName} ${itemName}`);
    const links = [
      { label: "小红书笔记 ↗", url: `https://www.xiaohongshu.com/search_result?keyword=${q}` },
      { label: "马蜂窝攻略 ↗", url: `https://www.mafengwo.cn/search/q.php?q=${q}` },
      { label: "高德位置 ↗", url: `https://www.amap.com/search?query=${q}` },
    ];
    if (region === "港澳" && isFood) {
      const orBase = cityName.includes("澳门")
        ? "https://www.openrice.com/zh/macau/restaurants?what="
        : "https://www.openrice.com/zh/hongkong/restaurants?what=";
      links.splice(1, 0, { label: "OpenRice 实评 ↗", url: `${orBase}${encodeURIComponent(itemName)}` });
    }
    return `<div class="card-platform-links">${links.map((l) => `<a class="ext-chip-link" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.label)}</a>`).join("")}</div>`;
  }

  function openPlaceDetailModal(guide, item, isFood) {
    const modal = document.getElementById("placeDetailModal");
    const titleEl = document.getElementById("placeDetailTitle");
    const subEl = document.getElementById("placeDetailSubtitle");
    const bodyEl = document.getElementById("placeDetailBody");
    if (!modal || !bodyEl) return;

    const img = safeUrl(item.image);
    const displayName = shortPlaceName(item.name);
    titleEl.textContent = displayName;
    subEl.textContent = isFood
      ? `${guide.name} · ${cleanEditorialText(item.type || "本地老店")}`
      : `${guide.name} · ${cleanEditorialText(item.district || "")}`;

    const mk = isFood
      ? (window.TravelInteractive?.getFoodMarks()[`${guide.id}::${item.name}`] || "")
      : (window.TravelInteractive?.getSpotMarks()[`${guide.id}::${item.name}`] || "");
    const markText = isFood
      ? (mk === "eaten" ? "已吃过" : mk === "want" ? "已想吃" : "加入想吃")
      : (mk === "been" ? "已打卡" : mk === "want" ? "已想去" : "加入想去");

    bodyEl.innerHTML = `
      ${img ? `<img class="place-modal-hero" src="${esc(img)}" alt="${esc(displayName)}" />` : ""}
      <div class="place-modal-pills">
        ${isFood
          ? `<span class="badge-soft-persimmon">${esc(shortPrice(item.avgPrice))}</span>
             ${(item.mustOrder || []).slice(0, 3).map((d) => `<span class="badge-soft-jade">必点 · ${esc(d)}</span>`).join("")}`
          : `<span class="badge-soft-persimmon">${esc(shortTicketBadge(item.ticketInfo))}</span>
             <span class="badge-soft-neutral">建议 ${esc(shortLead(item.recommendedDuration, 10) || "2 小时")}</span>
             ${item.rating ? `<span class="badge-soft-jade">评分 ${esc(item.rating)}</span>` : ""}`}
      </div>
      ${item.description ? `<p class="place-modal-desc">${esc(cleanEditorialText(item.description))}</p>` : ""}
      <div class="place-modal-kv">
        ${isFood
          ? `${item.localVerdict ? `<div><strong>食客口碑：</strong>${esc(cleanEditorialText(item.localVerdict))}</div>` : ""}
             ${item.tip ? `<div><strong>点单贴士：</strong>${esc(cleanEditorialText(item.tip))}</div>` : ""}
             ${item.district ? `<div><strong>所在位置：</strong>${esc(cleanEditorialText(item.district))}</div>` : ""}`
          : `<div><strong>门票与预约：</strong>${esc(cleanEditorialText(item.ticketInfo || "详见现场公示"))}</div>
             <div><strong>最佳时段：</strong>${esc(cleanEditorialText(item.bestTime || "全天皆宜"))}</div>
             ${item.photoSpot ? `<div><strong>拍摄机位：</strong>${esc(cleanEditorialText(item.photoSpot))}</div>` : ""}`}
      </div>
      <div class="place-modal-actions">
        <button type="button" class="btn-secondary-com btn-sm-com" id="pmMarkBtn">${markText}</button>
        <button type="button" class="btn-pine btn-sm-com" id="pmAddPlanBtn">+ 加入 Day 1 行程</button>
      </div>
      ${(() => {
        const nav = window.CityRouteMap?.resolvePlaceNavLinks
          ? window.CityRouteMap.resolvePlaceNavLinks(guide, displayName)
          : {
              amapUrl: `https://uri.amap.com/search?keyword=${encodeURIComponent(guide.name + " " + displayName)}&city=${encodeURIComponent(guide.name)}&callnative=1`,
              appleUrl: `https://maps.apple.com/?q=${encodeURIComponent(guide.name + " " + displayName)}`,
            };
        return `<div class="nav-cta-row">
          <a class="nav-chip-btn primary" href="${esc(nav.amapUrl)}" target="_blank" rel="noopener noreferrer">${SVG_NAV}<span>高德地图导航 ↗</span></a>
          <a class="nav-chip-btn" href="${esc(nav.appleUrl)}" target="_blank" rel="noopener noreferrer">${SVG_MAP_PIN}<span>Apple 地图 ↗</span></a>
        </div>`;
      })()}
      <div id="placeModalAmapSlot"></div>
      ${buildPlatformLinksHtml(guide.name, displayName, guide.region, isFood)}
    `;

    bodyEl.querySelector("#pmMarkBtn")?.addEventListener("click", (e) => {
      const next = isFood
        ? window.TravelInteractive?.toggleFoodMark(guide.id, item.name)
        : window.TravelInteractive?.toggleSpotMark(guide.id, item.name);
      e.currentTarget.textContent = isFood
        ? (next === "eaten" ? "已吃过" : next === "want" ? "已想吃" : "加入想吃")
        : (next === "been" ? "已打卡" : next === "want" ? "已想去" : "加入想去");
      showToast(next ? "已更新清单" : "已取消标记");
    });

    bodyEl.querySelector("#pmAddPlanBtn")?.addEventListener("click", () => {
      const added = window.TravelInteractive?.quickAddToCityPlan(
        guide.id, displayName, isFood ? shortPrice(item.avgPrice) : shortLead(item.district, 16), guides
      );
      syncHeaderCounts();
      state.drawerCityId = guide.id;
      showToast(added ? `已加入「${guide.name}」Day 1 行程` : `「${displayName}」已在行程中`);
    });

    modal.hidden = false;

    if (item.amapKeyword && window.TravelApiConnectors?.hasProviderKey?.("amapKey")) {
      window.TravelApiConnectors.fetchAmapPoi(item.amapKeyword, item.amapCity || guide.name).then((poi) => {
        const slot = document.getElementById("placeModalAmapSlot");
        if (!slot || !poi) return;
        slot.innerHTML = `<div class="amap-live-strip" style="margin-bottom:10px;"><strong>高德实时信息：</strong>${poi.rating ? `${esc(poi.rating)}分 · ` : ""}${poi.cost ? `人均 ¥${esc(poi.cost)} · ` : ""}${esc(poi.address || poi.name)}${poi.openTime ? ` · 营业 ${esc(poi.openTime)}` : ""}</div>`;
      });
    }
  }

  // =========================================================================
  // VIEW 4: Subframe 双栏城市详情页（清爽 Tab 分页架构，1:1 对齐展示页）
  // =========================================================================
  function platformClass(name) {
    const s = String(name || "");
    if (s.includes("小红书")) return "xhs";
    if (s.includes("知乎")) return "zhihu";
    if (s.includes("OpenRice")) return "openrice";
    if (s.includes("大众点评")) return "dianping";
    if (s.includes("马蜂窝")) return "mafengwo";
    if (s.includes("Google")) return "google";
    if (s.includes("TripAdvisor")) return "tripadvisor";
    if (s.includes("我的实测")) return "user-own";
    return "";
  }

  function renderSpotCardMarkup(guide, lm, idx) {
    const img = safeUrl(lm.image);
    const displayName = shortPlaceName(lm.name);
    const mk = window.TravelInteractive?.getSpotMarks()[`${guide.id}::${lm.name}`] || "";
    const lbl = mk === "been" ? "已打卡" : mk === "want" ? "已想去" : "想去";
    return `
      <article class="spot-row-card" data-open-place-idx="${idx}" data-place-kind="spot">
        ${img ? `<img class="spot-row-img" loading="lazy" decoding="async" src="${esc(img)}" alt="${esc(displayName)}" />` : ""}
        <div class="spot-row-body">
          <div class="spot-row-top">
            <h3>${esc(displayName)}</h3>
            <span class="rating-text">${esc(lm.rating ? `${lm.rating} 分` : "推荐")}</span>
          </div>
          <div class="spot-pill-row">
            <span class="badge-soft-persimmon">${esc(shortTicketBadge(lm.ticketInfo))}</span>
            <span class="badge-soft-neutral">建议 ${esc(shortLead(lm.recommendedDuration, 9) || "2 小时")}</span>
          </div>
          <div class="spot-camera-bar">
            <div class="cam-txt">${SVG_CAMERA}<span>${esc(shortPhotoSpot(lm.photoSpot || lm.description || ""))}</span></div>
            <div class="spot-row-actions">
              <button type="button" class="spot-act-btn ${mk ? "active" : ""}" data-spot-mark="${esc(lm.name)}">${lbl}</button>
              <button type="button" class="spot-act-btn" data-add-plan-place="${esc(displayName)}" data-add-plan-note="${esc(shortLead(lm.district, 16))}">+ 行程</button>
            </div>
          </div>
        </div>
      </article>`;
  }

  function renderFoodCardMarkup(guide, food, idx) {
    const img = safeUrl(food.image);
    const displayName = shortPlaceName(food.name);
    const mk = window.TravelInteractive?.getFoodMarks()[`${guide.id}::${food.name}`] || "";
    const lbl = mk === "eaten" ? "已吃" : mk === "want" ? "已想吃" : "想吃";
    return `
      <article class="spot-row-card" data-open-place-idx="${idx}" data-place-kind="food">
        ${img ? `<img class="spot-row-img" loading="lazy" decoding="async" src="${esc(img)}" alt="${esc(displayName)}" />` : ""}
        <div class="spot-row-body">
          <div class="spot-row-top">
            <h3>${esc(displayName)}</h3>
            <span class="badge-soft-persimmon">${esc(shortPrice(food.avgPrice))}</span>
          </div>
          <div class="spot-pill-row">
            <span class="badge-soft-neutral">${esc(shortLead(food.type || "本地老店", 11))}</span>
            ${(food.mustOrder || []).slice(0, 1).map((d) => `<span class="badge-soft-jade">招牌 · ${esc(d)}</span>`).join("")}
          </div>
          <div class="spot-camera-bar">
            <div class="cam-txt">${SVG_UTENSILS}<span>${esc(cleanEditorialText(food.localVerdict || food.description || ""))}</span></div>
            <div class="spot-row-actions">
              <button type="button" class="spot-act-btn ${mk ? "active" : ""}" data-food-mark="${esc(food.name)}">${lbl}</button>
              <button type="button" class="spot-act-btn" data-add-plan-place="${esc(displayName)}" data-add-plan-note="${esc(shortPrice(food.avgPrice))}">+ 行程</button>
            </div>
          </div>
        </div>
      </article>`;
  }

  function renderReviewsGrid(guide) {
    const staticReviews = guide.reviews?.items || [];
    const liveReviews = state.liveReviewsByCity[guide.id] || [];
    const userReviews = window.TravelInteractive ? window.TravelInteractive.getUserReviews(guide.id) : [];
    const allReviews = [...userReviews, ...liveReviews, ...staticReviews];

    const platforms = ["全部", ...new Set(allReviews.map((x) => x.platform).filter(Boolean))];
    if (!platforms.includes(state.reviewPlatform)) state.reviewPlatform = "全部";
    const visibleReviews = state.reviewPlatform === "全部" ? allReviews : allReviews.filter((x) => x.platform === state.reviewPlatform);

    const rowEl = document.getElementById("reviewPlatformRow");
    const gridEl = document.getElementById("reviewsGridContainer");
    if (rowEl) {
      rowEl.innerHTML = platforms.map((p) => `<button class="filter-pill ${state.reviewPlatform === p ? "active" : ""}" data-rev-platform="${esc(p)}">${esc(p)}</button>`).join("");
    }
    if (gridEl) {
      gridEl.innerHTML = visibleReviews.map((rev, idx) => {
        const reactKey = `rev:${guide.id}:${rev.id || idx}:${rev.target || ""}`;
        const liked = window.TravelInteractive ? window.TravelInteractive.isReacted(reactKey) : false;
        return `
          <div class="rev-card-com">
            <div class="rev-top-com">
              <span class="badge-soft-jade">${esc(rev.platform)}</span>
              <div style="display:flex;align-items:center;gap:6px;">
                <span class="rating-text">${esc(rev.rating || "4.8")} 分</span>
                ${rev.isUserOwn ? `<button class="spot-act-btn" data-del-urev="${esc(rev.id)}">删除</button>` : ""}
              </div>
            </div>
            <strong style="font-size:13.5px;color:var(--ink);">${esc(rev.target || "")}</strong>
            <blockquote>“${esc(cleanEditorialText(rev.quote || ""))}”</blockquote>
            <div class="rev-foot-com" style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
              <span>${esc(rev.sourceLabel || rev.author || "")} · ${esc(rev.date || "")}</span>
              <button type="button" class="spot-act-btn ${liked ? "active" : ""}" data-react-key="${esc(reactKey)}">${liked ? "已赞" : "有用"}</button>
            </div>
          </div>`;
      }).join("");
      gridEl.querySelectorAll("[data-del-urev]").forEach((btn) =>
        btn.addEventListener("click", () => { window.TravelInteractive?.deleteUserReview(guide.id, btn.dataset.delUrev); showToast("已删除点评"); renderReviewsGrid(guide); })
      );
      gridEl.querySelectorAll("[data-react-key]").forEach((btn) =>
        btn.addEventListener("click", () => { window.TravelInteractive?.toggleReaction(btn.dataset.reactKey); renderReviewsGrid(guide); })
      );
    }
  }

  function renderPlannedPreview(main, dest) {
    main.innerHTML = `
      <div class="subapp-shell">
        <section class="planned-preview">
          <span class="planned-seal">第 ${String(dest.order).padStart(2, "0")} 站 · ${esc(dest.region)} · 待解锁</span>
          <h1>${esc(dest.name)}</h1>
          <p class="tagline">${esc(dest.tagline || "")}</p>
          <div class="planned-blueprint">
            <strong>本站攻略正在采编中</strong>
            <ul>
              <li>梳理城市历史脉络、片区格局与经典动线。</li>
              <li>精选实拍机位、街坊老店与预约避坑贴士。</li>
            </ul>
          </div>
          <button class="btn-pine" id="backToLatestBtn">浏览已上线城市</button>
        </section>
      </div>`;
    main.querySelector("#backToLatestBtn")?.addEventListener("click", () => navigateToSubsite("home"));
  }

  function renderGuideView(main, cityId) {
    const dest = manifest.destinations.find((d) => d.id === cityId);
    const guide = guides[cityId];
    if (!dest) { renderOverviewView(main); return; }
    if (!guide) { renderPlannedPreview(main, dest); return; }

    const isSaved = getBookmarks().includes(guide.id);
    const savedNote = getNotesMap()[guide.id] || "";
    const geo = guide.geo || dest.geo || {};
    const needsFx = geo.currencyCode && geo.currencyCode !== "CNY";

    const lms = guide.landmarks?.items || [];
    const foods = guide.foods?.items || [];
    const routes = guide.itineraries?.routes || [];
    const tips = guide.practicalTips || [];
    const revs = guide.reviews?.items || [];
    const nbs = guide.historyAndCulture?.neighborhoods || [];
    const timeline = guide.historyAndCulture?.timeline || [];
    const themes = guide.historyAndCulture?.culturalThemes || [];

    const galleryItems = [
      { src: safeUrl(guide.hero?.image), caption: `${guide.name}城市封面` },
      ...lms.map((x) => ({ src: safeUrl(x.image), caption: shortPlaceName(x.name) })),
      ...foods.map((x) => ({ src: safeUrl(x.image), caption: shortPlaceName(x.name) })),
    ].filter((x) => x.src);
    const bento5 = galleryItems.slice(0, 5);

    const qf = guide.quickFacts || {};
    const decisionItems = [
      ["最佳季节", shortLead(qf.bestSeason, 16)],
      ["建议天数", shortLead(qf.recommendedDays, 12)],
      ["参考预算", shortLead(qf.budgetPerDay, 16)],
      ["今日天气", state.weatherCache[guide.id] || fallbackWeatherText(guide.id)],
      ["交通首选", shortTransport(qf.transportTip)],
    ];

    const cityDaysCount = Math.min(3, routes.length || 1);
    const cityDailyBudget = parseAvgBudget(dest);
    const currentOpt = TRAVELER_OPTIONS.find((o) => o.id === state.tripTravelers) || TRAVELER_OPTIONS[1];
    const calcCost = () => Math.round(cityDaysCount * cityDailyBudget * (TRAVELER_OPTIONS.find((o) => o.id === state.tripTravelers)?.mult || 2));
    const bookingTips = tips.filter((t) => /预约|门票|闭馆|交通|高峰|避坑|票/.test(`${t.category} ${t.title} ${t.detail}`)).slice(0, 3);
    const mainAlert = tips[0] || { title: "预约提醒", detail: "热门场馆建议提前在官方小程序确认预约时段与闭馆日。" };

    // Clean Tab Content (1:1 aligned with Subframe preview!)
    let tabHtml = "";
    if (state.cityTab === "foods") {
      const shownFoods = state.showAllFoods ? foods : foods.slice(0, 6);
      tabHtml = `
        <section class="city-section-block">
          <div class="city-section-head">
            <h2>地道老店</h2>
            <span style="font-size:12.5px;color:var(--ink-muted);">共 ${foods.length} 家 · 点击查看详情</span>
          </div>
          <div class="spot-list">
            ${shownFoods.map((f, idx) => renderFoodCardMarkup(guide, f, idx)).join("")}
          </div>
          ${foods.length > 6 ? `<div class="grid-expand-row"><button type="button" class="btn-secondary-com btn-sm-com" id="toggleAllFoodsTabBtn">${state.showAllFoods ? "收起部分老店" : `查看全部 ${foods.length} 家老店`}</button></div>` : ""}
        </section>`;
    } else if (state.cityTab === "routes") {
      tabHtml = `
        <section class="city-section-block">
          <div class="city-section-head">
            <h2>${cityDaysCount} 日不绕路路线与地图</h2>
            <span style="font-size:12.5px;color:var(--ink-muted);">按地铁与步行顺路编排</span>
          </div>
          <div class="day-timeline-grid">
            ${routes.slice(0, 3).map((rt, i) => `
              <div class="day-plan-card">
                <div class="day-plan-head">
                  <strong>Day ${i + 1}</strong>
                  <span>${esc(shortLead(rt.pace, 10) || "经典动线")}</span>
                </div>
                <div class="day-stop-list">
                  ${(rt.stops || []).map((st) => `
                    <div class="day-stop-row">
                      <span class="day-stop-time">${esc(st.time || "弹性")}</span>
                      <span class="day-stop-place">${esc(shortPlaceName(st.place))}</span>
                    </div>`).join("")}
                </div>
                <button type="button" class="spot-act-btn" style="margin-top:12px;width:100%;" data-apply-route="${esc(guide.id)}" data-route-idx="${i}">套用本日路线</button>
              </div>`).join("")}
          </div>
          <div id="routeExplorerMount" style="margin-top:18px;"></div>
        </section>`;
    } else if (state.cityTab === "tips") {
      tabHtml = `
        <section class="city-section-block">
          <h2>行前预约与避坑（${tips.length} 条）</h2>
          <div class="alert-card-com">
            <strong class="inline-icon">${SVG_ALERT}<span>${esc(cleanEditorialText(mainAlert.title))}</span></strong>
            <p>${esc(cleanEditorialText(mainAlert.detail))}</p>
          </div>
          <div class="spot-list">
            ${tips.slice(1).map((t) => `
              <div class="nb-card-com">
                <div class="nb-vibe-com">${esc(t.category || "贴士")}</div>
                <h3>${esc(cleanEditorialText(t.title))}</h3>
                <p style="-webkit-line-clamp:unset;margin-top:4px;">${esc(cleanEditorialText(t.detail))}</p>
              </div>`).join("")}
          </div>
        </section>`;
    } else if (state.cityTab === "reviews") {
      tabHtml = `
        <section class="city-section-block">
          <div class="city-section-head">
            <h2>真实口碑</h2>
            <button type="button" class="btn-secondary-com btn-sm-com" id="toggleComposerBtn">写实测点评</button>
          </div>
          <form class="user-review-composer" id="userReviewComposer" hidden>
            <div class="composer-grid">
              <input type="text" id="urevTarget" class="api-input" style="margin:0;" list="urevTargetList" placeholder="景点或餐厅名称" required />
              <datalist id="urevTargetList">
                ${lms.map((x) => `<option value="${esc(shortPlaceName(x.name))}"></option>`).join("")}
                ${foods.map((x) => `<option value="${esc(shortPlaceName(x.name))}"></option>`).join("")}
              </datalist>
              <select id="urevRating" class="api-input" style="margin:0;">
                <option value="5">5.0 强烈推荐</option>
                <option value="4.5">4.5 很不错</option>
                <option value="4">4.0 值得一去</option>
                <option value="3">3.0 中规中矩</option>
                <option value="2">2.0 建议避坑</option>
              </select>
            </div>
            <textarea id="urevQuote" class="notes-textarea" style="min-height:70px;margin-bottom:10px;" placeholder="写下排队情况、推荐菜品或避坑经验…" required></textarea>
            <div style="display:flex;justify-content:flex-end;gap:8px;">
              <button type="button" class="btn-secondary-com btn-sm-com" id="cancelComposerBtn">取消</button>
              <button type="submit" class="btn-pine btn-sm-com">发布点评</button>
            </div>
          </form>
          <div class="filter-row" id="reviewPlatformRow"></div>
          <div class="rev-grid-com" id="reviewsGridContainer"></div>

          <div class="nb-card-com" style="margin-top:22px;">
            <h3>私人出行笔记</h3>
            <p style="-webkit-line-clamp:unset;margin:4px 0 10px;">仅保存在当前设备浏览器，方便随时记录预订提醒。</p>
            <textarea class="notes-textarea" id="cityNoteInput" placeholder="记录想去的店铺、预订时间或备忘…">${esc(savedNote)}</textarea>
            <div style="display:flex;justify-content:flex-end;margin-top:8px;">
              <button type="button" class="btn-pine btn-sm-com" id="saveCityNoteBtn">保存笔记</button>
            </div>
          </div>
        </section>`;
    } else if (state.cityTab === "culture") {
      tabHtml = `
        <section class="city-section-block">
          <h2>城市印象与人文脉络</h2>
          <div class="overview-grid" style="margin-bottom:18px;">
            <div class="editorial-prose"><p style="margin:0;">${esc(guide.overview || "")}</p></div>
            <div class="wiki-live-card">
              <div class="wiki-live-head"><span>维基百科档案</span><span>实时摘要</span></div>
              <div class="wiki-live-body" id="wikiLiveBody">正在加载百科词条…</div>
            </div>
          </div>
          ${guide.historyAndCulture?.summary ? `<p style="font-size:14px;color:var(--ink-soft);margin:0 0 16px;">${esc(guide.historyAndCulture.summary)}</p>` : ""}
          ${timeline.length ? `
            <div class="timeline" style="margin-bottom:20px;">
              ${timeline.map((t) => `
                <div class="timeline-item">
                  <div class="timeline-period">${esc(t.period)}</div>
                  <h4 class="timeline-title">${esc(t.title)}</h4>
                  <p class="timeline-detail">${esc(t.detail)}</p>
                </div>`).join("")}
            </div>` : ""}
          ${themes.length ? `
            <div class="themes-grid" style="margin-bottom:20px;">
              ${themes.map((th) => {
                const img = safeUrl(th.image);
                return `
                  <div class="theme-card">
                    ${img ? `<img class="theme-card-img lightbox-trigger" loading="lazy" src="${esc(img)}" alt="${esc(th.title)}" data-caption="${esc(th.title)}" />` : ""}
                    <div class="theme-card-body"><h4>${esc(th.title)}</h4><p>${esc(th.description)}</p></div>
                  </div>`;
              }).join("")}
            </div>` : ""}
          <div class="live-toolbar">
            <div class="live-status-text" id="liveGalleryStatus">更多「${esc(guide.name)}」实景摄影图集</div>
            <button type="button" class="btn-secondary-com btn-sm-com" id="refreshLiveBtn">换一批实景</button>
          </div>
          <div class="live-gallery-grid" id="liveGalleryGrid"></div>
        </section>`;
    } else {
      // Default clean Subframe Overview Tab (`spots`)
      const shownSpots = state.showAllSpots ? lms : lms.slice(0, 4);
      tabHtml = `
        ${nbs.length ? `
        <section class="city-section-block">
          <h2>片区速懂</h2>
          <div class="nb-grid-3">
            ${nbs.slice(0, 3).map((nb) => `
              <div class="nb-card-com">
                <h3>${esc(shortPlaceName(nb.name))}</h3>
                <div class="nb-vibe-com">${esc(shortLead(nb.vibe, 16))}</div>
                <p>${esc(cleanEditorialText(nb.highlights || ""))}</p>
              </div>`).join("")}
          </div>
        </section>` : ""}

        <section class="city-section-block">
          <div class="city-section-head">
            <h2>核心打卡</h2>
            <span style="font-size:12.5px;color:var(--ink-muted);">共 ${lms.length} 处 · 点击卡片看门票与详情</span>
          </div>
          <div class="spot-list">
            ${shownSpots.map((lm, idx) => renderSpotCardMarkup(guide, lm, idx)).join("")}
          </div>
          ${lms.length > 4 ? `<div class="grid-expand-row"><button type="button" class="btn-secondary-com btn-sm-com" id="toggleAllSpotsBtn">${state.showAllSpots ? "收起至精选 4 处" : `查看全部 ${lms.length} 处打卡点`}</button></div>` : ""}
        </section>

        <section class="city-section-block">
          <div class="city-section-head">
            <h2>${cityDaysCount} 日不绕路路线</h2>
            <button type="button" class="section-more-btn" data-switch-tab="routes">交互地图与详单 →</button>
          </div>
          <div class="day-timeline-grid">
            ${routes.slice(0, 3).map((rt, i) => `
              <div class="day-plan-card">
                <div class="day-plan-head">
                  <strong>Day ${i + 1}</strong>
                  <span>${esc(shortLead(rt.pace, 10) || "经典动线")}</span>
                </div>
                <div class="day-stop-list">
                  ${(rt.stops || []).slice(0, 5).map((st) => `
                    <div class="day-stop-row">
                      <span class="day-stop-time">${esc(st.time || "弹性")}</span>
                      <span class="day-stop-place">${esc(shortPlaceName(st.place))}</span>
                    </div>`).join("")}
                </div>
              </div>`).join("")}
          </div>
        </section>

        <section class="city-section-block">
          <div class="alert-card-com">
            <strong class="inline-icon">${SVG_ALERT}<span>行前预约与避坑 · ${esc(cleanEditorialText(mainAlert.title))}</span></strong>
            <p>${esc(cleanEditorialText(mainAlert.detail))}</p>
          </div>
        </section>

        ${revs.length ? `
        <section class="city-section-block" style="margin-bottom:0;">
          <div class="city-section-head">
            <h2>真实口碑</h2>
            <button type="button" class="section-more-btn" data-switch-tab="reviews">查看全部 ${revs.length} 组反馈 →</button>
          </div>
          <div class="rev-grid-com">
            ${revs.slice(0, 2).map((r) => `
              <div class="rev-card-com">
                <div class="rev-top-com">
                  <span class="badge-soft-jade">${esc(r.platform)}</span>
                  <span class="rating-text">${esc(r.rating || "4.8")} 分</span>
                </div>
                <strong style="font-size:13.5px;color:var(--ink);">${esc(r.target || "")}</strong>
                <blockquote>“${esc(cleanEditorialText(r.quote || ""))}”</blockquote>
                <div class="rev-foot-com">${esc(r.sourceLabel || r.author || "")} · ${esc(r.date || "")}</div>
              </div>`).join("")}
          </div>
        </section>` : ""}
      `;
    }

    main.innerHTML = `
      <div class="city-page">
        ${state.citySubdomain ? `<div class="city-subdomain-banner" style="margin-bottom:12px;"><span>正在访问子域名 <strong>https://${esc(state.citySubdomain)}</strong></span><a class="wiki-link" style="margin:0;" href="https://yuyouji.app/">浏览全部城市 →</a></div>` : ""}

        <div class="city-topbar">
          <div class="city-breadcrumb">
            <button type="button" data-nav="home">首页</button>
            <span>/</span>
            <span>${esc(guide.region)}</span>
            <span>/</span>
            <strong>${esc(guide.name)}</strong>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn-secondary-com btn-sm-com" id="toggleBookmarkBtn">${isSaved ? "♥ 已收藏" : "♡ 收藏"}</button>
            <button type="button" class="btn-secondary-com btn-sm-com inline-icon" id="shareCityBtn">${SVG_SHARE}<span>分享</span></button>
          </div>
        </div>

        <div class="city-title-block">
          <h1>${esc(guide.name)} · ${esc(guide.subtitle || "")}</h1>
          <div class="city-meta-line">
            <span class="rating-badge-pine">${cityRating(dest)}分</span>
            <span>实测机位 ${lms.length} 处</span>
            <span>精选老店 ${foods.length} 家</span>
            ${guide.lastUpdated ? `<span>更新于 ${esc(guide.lastUpdated)}</span>` : ""}
          </div>
        </div>

        <div class="bento-mosaic" id="cityBento">
          ${bento5.map((p, i) => `
            <div class="bento-cell ${i === 0 ? "main" : ""}" data-bento-idx="${i}">
              <img src="${esc(p.src)}" alt="${esc(p.caption)}" />
              <span class="bento-label">${esc(p.caption)}</span>
            </div>`).join("")}
          <button type="button" class="bento-all-btn" id="openAllPhotosBtn">查看全部 ${galleryItems.length} 张实拍</button>
        </div>

        <div class="decision-strip">
          ${decisionItems.map(([k, v], i) => `
            <div class="decision-cell">
              <div class="decision-k">${k}</div>
              <div class="decision-v"${i === 3 ? ' id="cityQuickWeatherVal"' : ""}>${esc(v)}</div>
            </div>`).join("")}
        </div>

        <div class="city-layout">
          <div class="city-main-col">
            <div class="city-tabs-com" role="tablist">
              ${[
                ["spots", "概览与打卡"],
                ["foods", `地道老店 (${foods.length})`],
                ["routes", `${cityDaysCount}日路线与地图`],
                ["tips", `预约与避坑 (${tips.length})`],
                ["reviews", `真实口碑 (${revs.length})`],
                ["culture", "人文与图集"],
              ].map(([k, l]) => `<button type="button" class="city-tab-btn ${state.cityTab === k ? "active" : ""}" data-city-tab="${k}">${l}</button>`).join("")}
            </div>
            ${tabHtml}
          </div>

          <aside class="city-aside">
            <div class="aside-card">
              <h3>把${esc(guide.name)}排进你的假期</h3>
              <p>按出发日期与同行人数，对齐动线与参考预算。</p>
              <div class="aside-form-grid">
                <div class="aside-field">
                  <label for="tripDateInput">出发日期</label>
                  <input type="date" id="tripDateInput" value="${esc(state.tripStartDate)}" />
                </div>
                <div class="aside-field">
                  <label for="tripTravelersSelect">同行人数</label>
                  <select id="tripTravelersSelect">
                    ${TRAVELER_OPTIONS.map((o) => `<option value="${esc(o.id)}" ${state.tripTravelers === o.id ? "selected" : ""}>${esc(o.label)}</option>`).join("")}
                  </select>
                </div>
              </div>
              <div class="trip-pref-block">
                <span class="trip-pref-label">同行偏好（基于已核验景点与老店重排）</span>
                <div class="trip-pref-row" id="asidePrefRow">
                  ${TRIP_PREF_OPTIONS.map((p) => `<button type="button" class="pref-pill ${state.tripPreference === p.id ? "active" : ""}" data-trip-pref="${esc(p.id)}">${esc(p.label)}</button>`).join("")}
                </div>
              </div>
              <div class="aside-estimate-bar">
                <span id="asideEstimateLabel">${cityDaysCount} 天 · ${esc(currentOpt.label)} 预估</span>
                <strong id="asideEstimateVal">约 ¥${calcCost().toLocaleString("zh-CN")}</strong>
              </div>
              <div class="aside-cta-stack">
                <button type="button" class="btn-persimmon btn-block" id="generateCityTripBtn">一键生成我的${esc(guide.name)} ${cityDaysCount} 日行程</button>
                <button type="button" class="btn-secondary-com btn-block inline-icon aside-offline-btn ${getOfflinePacksMeta()[guide.id] ? "cached" : ""}" id="offlinePackCityBtn">
                  ${SVG_DOWNLOAD}
                  <span>${(() => {
                    const cached = getOfflinePacksMeta()[guide.id];
                    const totalCnt = collectCityOfflineUrls(guide.id).length;
                    if (state.offlineBusyCityId === guide.id) return `正在缓存本城实景图…`;
                    return cached ? `已离线缓存本城（${cached.count} 图）` : `离线缓存本城（${totalCnt} 张实景图）`;
                  })()}</span>
                </button>
                <button type="button" class="btn-secondary-com btn-block" id="exportCityPdfBtn">导出离线 PDF 攻略</button>
              </div>
              <div class="aside-embedded-booking">
                <h4>行前必约提醒</h4>
                <div class="booking-list">
                  ${bookingTips.map((t) => `
                    <div class="booking-row">
                      <strong>${esc(cleanEditorialText(t.category || "必看"))}</strong>
                      <span>${esc(cleanEditorialText(t.title))}</span>
                    </div>`).join("")}
                </div>
              </div>
            </div>

            <div class="aside-card aside-telemetry-card">
              <div class="telemetry-head">
                <span class="inline-icon">${SVG_SUN}<span>${esc(guide.name)}实时天气</span></span>
                <span>Open-Meteo</span>
              </div>
              <div id="weatherCardBody" style="font-size:12.5px;color:var(--ink-muted);">正在同步实时天气…</div>
              ${needsFx ? `
                <div style="margin-top:14px;padding-top:12px;border-top:1px dashed var(--border);">
                  <div class="telemetry-head">
                    <span>汇率换算 (${esc(geo.currencyCode)} ⇄ CNY)</span>
                    <span id="fxProviderLabel">实时牌价</span>
                  </div>
                  <div id="fxCardBody" style="font-size:12.5px;color:var(--ink-muted);">正在同步汇率…</div>
                </div>` : ""}
            </div>

            <div class="aside-card aside-walk-card">
              <div class="aside-walk-media">
                <img loading="lazy" src="${esc(safeUrl(lms[1]?.image || guide.hero?.image))}" alt="山海日行步行线" />
              </div>
              <div class="aside-walk-body">
                <div style="font-size:11.5px;color:var(--ink-muted);margin-bottom:4px;">街区漫游</div>
                <h3 style="font-size:16px;">山海日行 · 老街步行线</h3>
                <p style="margin-bottom:12px;font-size:12.5px;color:var(--ink-soft);">串联历史街巷与沿途小店，适合放慢脚步的半日步行。</p>
                <a class="btn-pine btn-block btn-sm-com" href="${WALKS_URL}" target="_blank" rel="noopener noreferrer">查看步行地图 ↗</a>
              </div>
            </div>
          </aside>
        </div>
      </div>
    `;

    // Wire Tabs
    main.querySelectorAll("[data-city-tab], [data-switch-tab]").forEach((btn) =>
      btn.addEventListener("click", () => {
        state.cityTab = btn.dataset.cityTab || btn.dataset.switchTab;
        renderGuideView(main, guide.id);
        main.querySelector(".city-tabs-com")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      })
    );

    // Wire Expand toggles inside Tabs
    main.querySelector("#toggleAllSpotsBtn")?.addEventListener("click", () => { state.showAllSpots = !state.showAllSpots; renderGuideView(main, guide.id); });
    main.querySelector("#toggleAllFoodsTabBtn")?.addEventListener("click", () => { state.showAllFoods = !state.showAllFoods; renderGuideView(main, guide.id); });

    // Wire Place Card Click -> Clean Detail Modal
    main.querySelectorAll("[data-open-place-idx]").forEach((card) =>
      card.addEventListener("click", (e) => {
        if (e.target.closest("button")) return;
        const idx = Number(card.dataset.openPlaceIdx);
        const isFood = card.dataset.placeKind === "food";
        const item = isFood ? foods[idx] : lms[idx];
        if (item) openPlaceDetailModal(guide, item, isFood);
      })
    );

    // Wire Bento Lightbox
    main.querySelectorAll("[data-bento-idx]").forEach((el) =>
      el.addEventListener("click", () => { state.lightboxItems = galleryItems; openLightbox(Number(el.dataset.bentoIdx)); })
    );
    main.querySelector("#openAllPhotosBtn")?.addEventListener("click", () => { state.lightboxItems = galleryItems; openLightbox(0); });

    // Wire Topbar & Conversion Aside Form
    main.querySelector("#toggleBookmarkBtn")?.addEventListener("click", (e) => {
      const saved = toggleBookmark(guide.id);
      e.currentTarget.textContent = saved ? "♥ 已收藏" : "♡ 收藏";
    });
    main.querySelector("#shareCityBtn")?.addEventListener("click", () => {
      const shareUrl = CAN_USE_CITY_PATH
        ? `${window.location.origin}/city/${encodeURIComponent(guide.id)}/`
        : `https://yuyouji.app/city/${encodeURIComponent(guide.id)}/`;
      navigator.clipboard?.writeText(shareUrl).catch(() => {});
      showToast(`已复制「${guide.name}」专属分享页链接`);
    });
    main.querySelectorAll("[data-trip-pref]").forEach((btn) =>
      btn.addEventListener("click", () => {
        state.tripPreference = btn.dataset.tripPref;
        main.querySelectorAll("[data-trip-pref]").forEach((b) => b.classList.toggle("active", b === btn));
      })
    );
    main.querySelector("#offlinePackCityBtn")?.addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      const span = btn.querySelector("span");
      if (state.offlineBusyCityId === guide.id) return;
      const existing = getOfflinePacksMeta()[guide.id];
      if (existing) {
        await removeCityOfflinePack(guide.id);
        btn.classList.remove("cached");
        if (span) span.textContent = `离线缓存本城（${collectCityOfflineUrls(guide.id).length} 张实景图）`;
        return;
      }
      btn.disabled = true;
      await downloadCityOfflinePack(guide.id, (done, total) => {
        if (span) span.textContent = `正在缓存 ${done}/${total}…`;
      });
      btn.disabled = false;
      const updated = getOfflinePacksMeta()[guide.id];
      if (updated) {
        btn.classList.add("cached");
        if (span) span.textContent = `已离线缓存本城（${updated.count} 图）`;
      }
    });
    main.querySelector("#exportCityPdfBtn")?.addEventListener("click", () => window.print());

    const dateInput = main.querySelector("#tripDateInput");
    const travSelect = main.querySelector("#tripTravelersSelect");
    const refreshEst = () => {
      const opt = TRAVELER_OPTIONS.find((o) => o.id === state.tripTravelers) || TRAVELER_OPTIONS[1];
      const lbl = main.querySelector("#asideEstimateLabel");
      const val = main.querySelector("#asideEstimateVal");
      if (lbl) lbl.textContent = `${cityDaysCount} 天 · ${opt.label} 预估`;
      if (val) val.textContent = `约 ¥${calcCost().toLocaleString("zh-CN")}`;
    };
    dateInput?.addEventListener("change", (e) => { state.tripStartDate = e.target.value || defaultNextSaturday(); });
    travSelect?.addEventListener("change", (e) => { state.tripTravelers = e.target.value; refreshEst(); });
    main.querySelector("#generateCityTripBtn")?.addEventListener("click", () => {
      applyCityRouteToPlan(guide.id, null, {
        startDate: dateInput?.value || state.tripStartDate,
        travelers: travSelect?.value || state.tripTravelers,
        preference: state.tripPreference,
      });
    });

    // Wire Quick Marks & Add to Trip
    main.querySelectorAll("[data-spot-mark]").forEach((btn) =>
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const next = window.TravelInteractive?.toggleSpotMark(guide.id, btn.dataset.spotMark);
        btn.textContent = next === "been" ? "已打卡" : next === "want" ? "已想去" : "想去";
        btn.classList.toggle("active", !!next);
        showToast(next === "been" ? "已标记打卡" : next === "want" ? "已加入想去清单" : "已取消标记");
      })
    );
    main.querySelectorAll("[data-food-mark]").forEach((btn) =>
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const next = window.TravelInteractive?.toggleFoodMark(guide.id, btn.dataset.foodMark);
        btn.textContent = next === "eaten" ? "已吃" : next === "want" ? "已想吃" : "想吃";
        btn.classList.toggle("active", !!next);
        showToast(next === "eaten" ? "已标记吃过" : next === "want" ? "已加入想吃清单" : "已取消标记");
      })
    );
    main.querySelectorAll("[data-add-plan-place]").forEach((btn) =>
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const added = window.TravelInteractive?.quickAddToCityPlan(guide.id, btn.dataset.addPlanPlace, btn.dataset.addPlanNote, guides);
        syncHeaderCounts();
        state.drawerCityId = guide.id;
        showToast(added ? `已加入「${guide.name}」Day 1 行程` : `「${btn.dataset.addPlanPlace}」已在行程中`);
      })
    );

    // Tab-specific mounts
    if (state.cityTab === "routes") {
      const mount = main.querySelector("#routeExplorerMount");
      if (mount && window.CityRouteMap) {
        cleanupGuideWidgets();
        activeRouteMapCtrl = window.CityRouteMap.mountRouteExplorer(mount, { guide, guides, cityGeo: geo, showToast });
      }
    } else if (state.cityTab === "reviews") {
      renderReviewsGrid(guide);
      main.querySelector("#reviewPlatformRow")?.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-rev-platform]");
        if (!btn) return;
        state.reviewPlatform = btn.dataset.revPlatform;
        renderReviewsGrid(guide);
      });
      const composer = main.querySelector("#userReviewComposer");
      main.querySelector("#toggleComposerBtn")?.addEventListener("click", () => { if (composer) composer.hidden = !composer.hidden; });
      main.querySelector("#cancelComposerBtn")?.addEventListener("click", () => { if (composer) composer.hidden = true; });
      composer?.addEventListener("submit", (e) => {
        e.preventDefault();
        const target = document.getElementById("urevTarget").value.trim();
        const quote = document.getElementById("urevQuote").value.trim();
        if (!target || !quote) return;
        window.TravelInteractive?.addUserReview(guide.id, { target, rating: document.getElementById("urevRating").value, quote });
        composer.reset(); composer.hidden = true; state.reviewPlatform = "全部";
        renderReviewsGrid(guide); showToast("点评已发布");
      });
      main.querySelector("#saveCityNoteBtn")?.addEventListener("click", () => saveCityNote(guide.id, document.getElementById("cityNoteInput").value));
    } else if (state.cityTab === "culture") {
      hydrateWikiSummary(guide);
      hydrateLiveGallery(guide);
      main.querySelector("#refreshLiveBtn")?.addEventListener("click", () => hydrateLiveGallery(guide));
    }

    bindCommonActions(main);
    bindLightboxTriggers();
    hydrateAsideLiveApis(guide);
  }

  // --- Live API Hydration ---
  function shortDayLabel(dateStr, idx) {
    if (idx === 0) return "今天";
    if (idx === 1) return "明天";
    const d = new Date(`${dateStr}T00:00:00`);
    const names = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
    return isNaN(d.getTime()) ? dateStr.slice(5) : `${dateStr.slice(5)} ${names[d.getDay()]}`;
  }

  async function hydrateAsideLiveApis(guide) {
    const cfg = window.TravelApiConnectors?.getConfig?.() || {};
    const dest = manifest.destinations.find((d) => d.id === guide.id) || {};
    const geo = guide.geo || dest.geo || {};

    const weatherBody = document.getElementById("weatherCardBody");
    if (weatherBody && cfg.enableWeather !== false && geo.lat != null && geo.lng != null) {
      const w = await window.TravelApiConnectors.fetchWeather(geo.lat, geo.lng);
      if (w && document.getElementById("weatherCardBody")) {
        const badgeVal = `${w.current.temp}°C ${w.current.label || ""}`.trim();
        state.weatherCache[guide.id] = badgeVal;
        const quickEl = document.getElementById("cityQuickWeatherVal");
        if (quickEl) quickEl.textContent = badgeVal;
        document.getElementById("weatherCardBody").innerHTML = `
          <div style="display:flex;align-items:baseline;gap:8px;margin-bottom:8px;">
            <span class="weather-temp-lg" style="line-height:1.1;">${esc(w.current.temp)}<small style="font-size:15px;font-weight:600;">°C</small></span>
            <span style="font-size:12.5px;color:var(--ink-soft);">${esc(w.current.label)} · 体感 ${esc(w.current.feelsLike)}°C${w.airQuality ? ` · AQI ${esc(w.airQuality.aqi)}` : ""}</span>
          </div>
          <div class="weather-advice" style="font-size:12px;padding:8px 10px;margin-bottom:8px;">${esc(w.advice)}</div>
          <div class="forecast-strip">
            ${(w.daily || []).slice(0, 5).map((d, idx) => `
              <div class="forecast-day">
                <div>${esc(shortDayLabel(d.date, idx))}</div>
                <div class="f-temp" style="margin-top:4px;">${esc(d.tMin)}°~${esc(d.tMax)}°</div>
              </div>`).join("")}
          </div>`;
      } else if (document.getElementById("weatherCardBody")) {
        document.getElementById("weatherCardBody").textContent = "暂未获取实时天气，不影响正文浏览。";
      }
    }

    const fxBody = document.getElementById("fxCardBody");
    if (fxBody && geo.currencyCode && geo.currencyCode !== "CNY" && cfg.enableFx !== false) {
      const fx = await window.TravelApiConnectors.fetchFxRate(geo.currencyCode, "CNY");
      if (fx && document.getElementById("fxCardBody")) {
        const prov = document.getElementById("fxProviderLabel");
        if (prov) prov.textContent = (fx.provider || "实时牌价").replace(/\s*\(免\s*Key\)/gi, "");
        document.getElementById("fxCardBody").innerHTML = `
          <div class="fx-rate-line" style="font-size:15px;">1 ${esc(fx.base)} ≈ ¥${esc(fx.rate)} CNY</div>
          <div class="fx-calc-row" style="margin-top:8px;">
            <div class="fx-input-group"><span>${esc(fx.base)}</span><input type="number" id="fxInputBase" value="100" min="0" step="10" /></div>
            <span style="color:var(--ink-muted);font-weight:700;">⇄</span>
            <div class="fx-input-group"><span>CNY</span><input type="number" id="fxInputCny" value="${(100 * fx.rate).toFixed(2)}" min="0" step="10" /></div>
          </div>`;
        const b = document.getElementById("fxInputBase");
        const c = document.getElementById("fxInputCny");
        b?.addEventListener("input", () => { const v = parseFloat(b.value); c.value = isNaN(v) ? "" : (v * fx.rate).toFixed(2); });
        c?.addEventListener("input", () => { const v = parseFloat(c.value); b.value = isNaN(v) ? "" : (v * fx.inverseRate).toFixed(2); });
      }
    }
  }

  async function hydrateWikiSummary(guide) {
    const wikiBody = document.getElementById("wikiLiveBody");
    if (!wikiBody) return;
    const wiki = await window.TravelApiConnectors?.fetchWikiSummary?.(guide.wikiQueries?.cityTitle || guide.name);
    if (wiki && document.getElementById("wikiLiveBody")) {
      const fb = safeUrl(guide.landmarks?.items?.[0]?.image || guide.hero?.image);
      const thumbSrc = safeUrl(wiki.thumbnail) || fb;
      document.getElementById("wikiLiveBody").innerHTML = `
        ${thumbSrc ? `<img class="wiki-live-thumb lightbox-trigger" loading="lazy" referrerpolicy="no-referrer" src="${esc(thumbSrc)}" data-fb="${esc(fb)}" alt="${esc(wiki.title)}" onerror="if(this.dataset.fb && this.src.indexOf(this.dataset.fb)===-1){this.src=this.dataset.fb;this.dataset.fb='';}else{this.remove();}" />` : ""}
        <div>${esc(wiki.extract.slice(0, 110))}${wiki.extract.length > 110 ? "…" : ""}</div>
        <a class="wiki-link" href="${esc(safeUrl(wiki.pageUrl))}" target="_blank" rel="noopener noreferrer">阅读完整词条 →</a>`;
      bindLightboxTriggers();
    } else if (document.getElementById("wikiLiveBody")) {
      document.getElementById("wikiLiveBody").textContent = "离线或受限网络，暂未连接到维基百科。";
    }
  }

  async function hydrateLiveGallery(guide) {
    const grid = document.getElementById("liveGalleryGrid");
    const statusEl = document.getElementById("liveGalleryStatus");
    if (!grid || !statusEl) return;
    statusEl.textContent = `正在同步「${guide.name}」实景照片…`;
    const { photos } = await (window.TravelApiConnectors?.fetchDestinationGallery?.(guide) || Promise.resolve({ photos: [] }));
    const allPhotos = [...(state.extraLivePhotosByCity[guide.id] || []), ...photos];
    if (!document.getElementById("liveGalleryGrid")) return;
    if (allPhotos.length) {
      statusEl.textContent = `已同步 ${allPhotos.length} 张实景照片`;
      grid.innerHTML = allPhotos.map((p) => `<div class="gallery-tile"><img class="lightbox-trigger" loading="lazy" referrerpolicy="no-referrer" src="${esc(safeUrl(p.url))}" alt="${esc(p.label)}" data-full="${esc(safeUrl(p.fullUrl) || safeUrl(p.url))}" data-caption="${esc(p.label)}" onerror="this.closest('.gallery-tile')?.remove()" /><div class="gallery-tile-meta"><div class="gallery-tile-title">${esc(p.label)}</div></div></div>`).join("");
      bindLightboxTriggers();
    } else {
      statusEl.textContent = "暂未获取到更多在线实景图，请点击顶部画廊浏览本地档案。";
    }
  }

  // --- Legacy Subapp Wrappers ---
  function renderOverviewView(main) {
    const s = manifest.stats;
    const changelog = manifest.changelog || [];
    const byRegion = {};
    (manifest.regions || []).forEach((r) => (byRegion[r] = []));
    manifest.destinations.forEach((d) => { if (!byRegion[d.region]) byRegion[d.region] = []; byRegion[d.region].push(d); });
    main.innerHTML = `
      <div class="subapp-shell">
        <section class="overview-hero">
          <h1>${esc(manifest.title || "山海行纪")}</h1>
          <p>${esc(manifest.strategy?.description || manifest.subtitle || "")}</p>
          <div class="stat-cards-row">
            <div class="stat-kpi"><div class="stat-kpi-num">${s.unlockedCount} / ${s.totalPlanned}</div><div class="stat-kpi-label">已解锁目的地</div></div>
            <div class="stat-kpi"><div class="stat-kpi-num">${s.totalLandmarks}</div><div class="stat-kpi-label">打卡点与机位</div></div>
            <div class="stat-kpi"><div class="stat-kpi-num">${s.totalFoods}</div><div class="stat-kpi-label">本地老字号</div></div>
            <div class="stat-kpi"><div class="stat-kpi-num">${s.totalReviews}</div><div class="stat-kpi-label">真实游客口碑</div></div>
          </div>
        </section>
        <div id="discoverStudioMount"></div>
        <section class="guide-section">
          <div class="section-header"><div><div class="section-kicker">ATLAS</div><h2>八大区域路线图</h2></div></div>
          <div class="region-matrix">
            ${Object.entries(byRegion).map(([region, items]) => `
              <div class="region-box">
                <div class="region-box-head"><h3>${esc(region)}</h3><span style="font-size:12px;color:var(--ink-muted);">${items.filter((d) => d.status !== "planned").length} / ${items.length}</span></div>
                <div class="region-city-pills">
                  ${items.map((d) => `<button class="city-pill-btn ${d.status === "completed" ? "completed" : d.status === "in-progress" ? "unlocked" : ""}" data-open-city="${esc(d.id)}"><span>${esc(d.name)}</span></button>`).join("")}
                </div>
              </div>`).join("")}
          </div>
        </section>
        <section class="guide-section">
          <div class="section-header"><div><div class="section-kicker">UPDATES</div><h2>近期更新日志</h2></div></div>
          <div class="changelog-list">
            ${changelog.slice(0, 10).map((log) => `
              <div class="changelog-item">
                <div class="changelog-top"><div><button class="changelog-city-btn" data-open-city="${esc(log.cityId)}">${esc(log.cityName)}</button> <span class="dest-region-tag">${esc(log.region || "")}</span></div><span class="changelog-date">${esc(log.date)}</span></div>
                <p class="changelog-summary">${esc(log.summary)}</p>
              </div>`).join("")}
          </div>
        </section>
      </div>`;
    bindCommonActions(main);
    const mount = document.getElementById("discoverStudioMount");
    if (mount && window.TravelInteractive) {
      window.TravelInteractive.renderDiscoverWidgets(mount, { manifest, guides, onOpenGuide: (id) => selectDestination(id), showToast });
    }
  }

  function renderBookmarksView(main) {
    const bookmarks = getBookmarks();
    const notes = getNotesMap();
    const savedIds = [...new Set([...bookmarks, ...Object.keys(notes)])];
    if (!savedIds.length) {
      main.innerHTML = `<div class="subapp-shell"><div class="empty-state-com">还没有收藏城市或笔记。<br/><br/><button type="button" class="btn-pine" data-nav="home">浏览目的地</button></div></div>`;
      bindCommonActions(main); return;
    }
    main.innerHTML = `
      <div class="subapp-shell">
        <div class="section-head-com"><div><h2>我的心愿单</h2><p>保存在当前设备，共 ${savedIds.length} 座城市</p></div></div>
        <div class="dest-grid-4">${savedIds.map((id) => { const d = manifest.destinations.find((x) => x.id === id); return d ? renderDestCard(d) : ""; }).join("")}</div>
      </div>`;
    bindCommonActions(main);
  }

  // --- Shared Event Binding ---
  function bindCommonActions(scope) {
    scope.querySelectorAll("[data-open-city]").forEach((el) =>
      el.addEventListener("click", (e) => {
        if (e.target.closest("[data-wish]") || e.target.closest("[data-apply-route]")) return;
        selectDestination(el.dataset.openCity, el.dataset.openTab || "spots");
      })
    );
    scope.querySelectorAll("[data-wish]").forEach((btn) =>
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const saved = toggleBookmark(btn.dataset.wish);
        btn.classList.toggle("saved", saved);
        btn.textContent = saved ? "♥" : "♡";
      })
    );
    scope.querySelectorAll("[data-apply-route]").forEach((btn) =>
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const idx = btn.dataset.routeIdx != null ? Number(btn.dataset.routeIdx) : null;
        applyCityRouteToPlan(btn.dataset.applyRoute, idx);
      })
    );
    scope.querySelectorAll("[data-nav]").forEach((btn) => btn.addEventListener("click", () => navigateToSubsite(btn.dataset.nav)));
    scope.querySelectorAll("[data-open-install]").forEach((btn) => btn.addEventListener("click", openInstallModal));
  }

  // --- Trip Drawer & Wishlist Modal ---
  function openTripDrawer() {
    document.getElementById("drawerBackdrop").hidden = false;
    document.getElementById("tripDrawer").hidden = false;
    renderTripDrawer();
  }

  function closeTripDrawer() {
    document.getElementById("drawerBackdrop").hidden = true;
    document.getElementById("tripDrawer").hidden = true;
  }

  function renderTripDrawer() {
    const plans = getTripPlans();
    const shared = state.sharedTripBanner;
    const cityIds = Object.keys(plans).filter((id) => guides[id] && Object.keys(plans[id]?.days || {}).length);
    const bar = document.getElementById("drawerCityBar");
    const body = document.getElementById("drawerBody");

    const showingSharedOnly = shared && (!cityIds.includes(shared.cityId) || state.drawerCityId === shared.cityId);
    const activeCityId = showingSharedOnly ? shared.cityId : (cityIds.includes(state.drawerCityId) ? state.drawerCityId : cityIds[0]);

    if (!activeCityId) {
      bar.innerHTML = "";
      body.innerHTML = `<div class="empty-state-com">行程单还是空的。<br/><br/><button type="button" class="btn-pine btn-sm-com" id="quickGenSuzhouBtn">套用苏州 3 日经典线</button></div>`;
      body.querySelector("#quickGenSuzhouBtn")?.addEventListener("click", () => applyCityRouteToPlan(guides.suzhou ? "suzhou" : pickInitialDestination()));
      return;
    }

    state.drawerCityId = activeCityId;
    const tabIds = Array.from(new Set([...(shared ? [shared.cityId] : []), ...cityIds]));
    bar.innerHTML = tabIds.map((id) => `<button type="button" class="wb-pill ${id === activeCityId ? "active" : ""}" data-drawer-city="${esc(id)}">${esc(guides[id]?.name || id)}${shared?.cityId === id ? " · 分享" : ""}</button>`).join("");
    bar.querySelectorAll("[data-drawer-city]").forEach((b) => b.addEventListener("click", () => { state.drawerCityId = b.dataset.drawerCity; renderTripDrawer(); }));

    const isSharedPreview = Boolean(shared && shared.cityId === activeCityId);
    const cur = isSharedPreview ? shared.plan : plans[activeCityId];
    const dayKeys = Object.keys(cur.days || {}).sort((a, b) => Number(a) - Number(b));

    const sharedBannerHtml = isSharedPreview ? `
      <div class="drawer-shared-banner">
        <span>已载入分享的「<strong>${esc(guides[activeCityId]?.name || "")} ${dayKeys.length} 日行程</strong>」，可保存到本机修改</span>
        <div style="display:flex;gap:6px;">
          <button type="button" class="btn-pine btn-sm-com" id="saveSharedTripBtn">保存到我的行程单</button>
          <button type="button" class="btn-secondary-com btn-sm-com" id="dismissSharedTripBtn">忽略</button>
        </div>
      </div>` : "";

    const metaBanner = cur.startDate || cur.travelersLabel || cur.estimatedCost || cur.preferenceLabel ? `
      <div class="drawer-meta-banner">
        <span>${cur.startDate ? `出发：<strong>${esc(cur.startDate)}</strong>` : ""}${cur.travelersLabel ? ` · <strong>${esc(cur.travelersLabel)}</strong>` : ""}${cur.preferenceLabel ? ` · <strong>${esc(cur.preferenceLabel)}</strong>` : ""}</span>
        ${cur.estimatedCost ? `<span>预估 <strong>约 ¥${Number(cur.estimatedCost).toLocaleString("zh-CN")}</strong></span>` : ""}
      </div>` : "";

    const prefBarHtml = !isSharedPreview ? `
      <div class="drawer-pref-bar">
        <span class="trip-pref-label">偏好重排</span>
        ${TRIP_PREF_OPTIONS.map((p) => `<button type="button" class="pref-pill ${(cur.preference || "standard") === p.id ? "active" : ""}" data-drawer-pref="${esc(p.id)}">${esc(p.label)}</button>`).join("")}
      </div>` : "";

    body.innerHTML = sharedBannerHtml + metaBanner + prefBarHtml + dayKeys.map((dk) => `
      <div class="drawer-day-block">
        <h4>Day ${esc(dk)}（${(cur.days[dk] || []).length} 站）</h4>
        ${(cur.days[dk] || []).map((st, idx) => `
          <div class="drawer-stop-item">
            <div class="drawer-stop-info">
              <strong>${st.time ? esc(st.time) + " · " : ""}${esc(shortPlaceName(st.place))}</strong>
              <span>${esc(st.note || "")}</span>
            </div>
            ${!isSharedPreview ? `<button type="button" class="drawer-rm-btn" data-rm-day="${esc(dk)}" data-rm-idx="${idx}" aria-label="移除">✕</button>` : ""}
          </div>`).join("")}
      </div>`).join("");

    body.querySelector("#saveSharedTripBtn")?.addEventListener("click", () => {
      const nextPlans = getTripPlans();
      nextPlans[activeCityId] = {
        ...shared.plan,
        budget: nextPlans[activeCityId]?.budget || {
          transport: 1600, hotelPerNight: guides[activeCityId]?.region === "港澳" ? 900 : 450,
          foodPerDay: guides[activeCityId]?.region === "港澳" ? 350 : 200, tickets: 300, localTransit: 150, shopping: 500,
        },
        packing: nextPlans[activeCityId]?.packing || [],
      };
      saveTripPlans(nextPlans);
      state.sharedTripBanner = null;
      showToast(`已保存分享的「${guides[activeCityId]?.name || ""}」行程单`);
      renderTripDrawer();
    });
    body.querySelector("#dismissSharedTripBtn")?.addEventListener("click", () => {
      state.sharedTripBanner = null;
      renderTripDrawer();
    });
    body.querySelectorAll("[data-drawer-pref]").forEach((b) =>
      b.addEventListener("click", () => {
        state.tripPreference = b.dataset.drawerPref;
        applyCityRouteToPlan(activeCityId, null, {
          startDate: cur.startDate,
          travelers: TRAVELER_OPTIONS.find((o) => o.label === cur.travelersLabel)?.id || state.tripTravelers,
          preference: b.dataset.drawerPref,
        });
      })
    );
    body.querySelectorAll("[data-rm-idx]").forEach((b) =>
      b.addEventListener("click", () => {
        cur.days[b.dataset.rmDay].splice(Number(b.dataset.rmIdx), 1);
        if (!cur.days[b.dataset.rmDay].length) delete cur.days[b.dataset.rmDay];
        if (!Object.keys(cur.days).length) delete plans[activeCityId];
        saveTripPlans(plans);
        renderTripDrawer();
      })
    );
  }

  function renderWishlistModal() {
    const body = document.getElementById("wishlistModalBody");
    const ids = getBookmarks();
    if (!ids.length) { body.innerHTML = '<div class="empty-state-com">还没有收藏目的地，点击城市卡片爱心即可加入。</div>'; return; }
    body.innerHTML = `<div class="spot-list">${ids.map((id) => {
      const g = guides[id]; const d = manifest.destinations.find((x) => x.id === id);
      if (!d) return "";
      const img = safeUrl(g?.hero?.image || d.heroImage);
      return `
        <div class="spot-row-card" style="grid-template-columns:84px minmax(0,1fr);padding:10px;gap:12px;">
          ${img ? `<img class="spot-row-img" style="width:84px;height:64px;" src="${esc(img)}" alt="${esc(d.name)}" />` : ""}
          <div class="spot-row-top" style="margin:0;align-items:center;">
            <div style="min-width:0;"><strong>${esc(d.name)}</strong><div style="font-size:12px;color:var(--ink-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(d.tagline || "")}</div></div>
            <div style="display:flex;gap:6px;flex-shrink:0;">
              <button type="button" class="btn-pine btn-sm-com" data-wish-go="${esc(id)}">打开</button>
              <button type="button" class="btn-secondary-com btn-sm-com" data-wish-rm="${esc(id)}">移除</button>
            </div>
          </div>
        </div>`;
    }).join("")}</div>`;
    body.querySelectorAll("[data-wish-go]").forEach((b) => b.addEventListener("click", () => { document.getElementById("wishlistModal").hidden = true; selectDestination(b.dataset.wishGo); }));
    body.querySelectorAll("[data-wish-rm]").forEach((b) => b.addEventListener("click", () => { toggleBookmark(b.dataset.wishRm, true); renderWishlistModal(); }));
  }

  // --- Lightbox & Modals ---
  function bindLightboxTriggers() {
    const imgs = Array.from(document.querySelectorAll(".lightbox-trigger"));
    imgs.forEach((img) => {
      img.onclick = () => {
        state.lightboxItems = imgs.map((el) => ({ src: el.dataset.full || el.src, caption: el.dataset.caption || el.alt || "" }));
        openLightbox(imgs.indexOf(img));
      };
    });
  }

  function openLightbox(idx) {
    if (!state.lightboxItems.length) return;
    state.lightboxIndex = (idx + state.lightboxItems.length) % state.lightboxItems.length;
    const item = state.lightboxItems[state.lightboxIndex];
    document.getElementById("lightboxImg").src = item.src;
    document.getElementById("lightboxCaption").textContent = `${item.caption} (${state.lightboxIndex + 1}/${state.lightboxItems.length})`;
    document.getElementById("lightbox").hidden = false;
  }

  function closeLightbox() { document.getElementById("lightbox").hidden = true; }

  function readDraftApiConfig() {
    return {
      enableWeather: document.getElementById("cfgEnableWeather").checked,
      enableFx: document.getElementById("cfgEnableFx").checked,
      enableWiki: document.getElementById("cfgEnableWiki").checked,
      amapKey: document.getElementById("cfgAmapKey").value.trim(),
      googlePlacesKey: document.getElementById("cfgGooglePlacesKey").value.trim(),
      tripadvisorKey: document.getElementById("cfgTripadvisorKey").value.trim(),
      unsplashKey: document.getElementById("cfgUnsplashKey").value.trim(),
      pexelsKey: document.getElementById("cfgPexelsKey").value.trim(),
    };
  }

  async function runSinglePing(provider) {
    const el = document.getElementById(`ping-${provider}`);
    if (!el) return;
    el.className = "ping-result";
    el.textContent = "测试中…";
    const res = await window.TravelApiConnectors.pingProvider(provider, readDraftApiConfig());
    el.className = `ping-result ${res.ok ? "ok" : "fail"}`;
    el.textContent = `${res.message}${res.latencyMs ? ` · ${res.latencyMs}ms` : ""}`;
  }

  async function openApiModal() {
    const cfg = window.TravelApiConnectors.getConfig();
    document.getElementById("cfgEnableWeather").checked = cfg.enableWeather !== false;
    document.getElementById("cfgEnableFx").checked = cfg.enableFx !== false;
    document.getElementById("cfgEnableWiki").checked = cfg.enableWiki !== false;
    document.getElementById("cfgAmapKey").value = cfg.amapKey || "";
    document.getElementById("cfgGooglePlacesKey").value = cfg.googlePlacesKey || "";
    document.getElementById("cfgTripadvisorKey").value = cfg.tripadvisorKey || "";
    document.getElementById("cfgUnsplashKey").value = cfg.unsplashKey || "";
    document.getElementById("cfgPexelsKey").value = cfg.pexelsKey || "";
    document.getElementById("apiModal").hidden = false;

    const pInfo = await window.TravelApiConnectors.detectProxy(true);
    const banner = document.getElementById("proxyModeBanner");
    const syncBtn = document.getElementById("syncServerKeysBtn");
    if (pInfo.available) {
      const serverKeys = Object.entries(pInfo.configuredOnServer || {}).filter(([, v]) => v).map(([k]) => k.replace("Key", ""));
      banner.className = "proxy-banner connected";
      banner.innerHTML = pInfo.mode === "cloud-serverless"
        ? `已连接 Cloudflare 边缘代理${serverKeys.length ? ` · 已生效：<code>${esc(serverKeys.join(", "))}</code>` : ""}`
        : `已连接本地代理${serverKeys.length ? ` · 已加载：<code>${esc(serverKeys.join(", "))}</code>` : ""}`;
      syncBtn.hidden = pInfo.mode === "cloud-serverless";
    } else {
      banner.className = "proxy-banner static";
      banner.innerHTML = "当前为离线/静态直连模式：天气、汇率与本地图文可直接浏览。";
      syncBtn.hidden = true;
    }
  }

  function closeApiModal() { document.getElementById("apiModal").hidden = true; }
  function openInstallModal() {
    const nb = document.getElementById("nativeInstallBox");
    if (nb) nb.hidden = !state.deferredInstallPrompt;
    renderOfflinePacksManager();
    document.getElementById("installModal").hidden = false;
  }
  function closeInstallModal() { document.getElementById("installModal").hidden = true; }

  function setupPwaSupport() {
    if ("serviceWorker" in navigator && /^https?:$/i.test(window.location.protocol) && !IS_NATIVE_SHELL) {
      window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {}));
    }
    window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); state.deferredInstallPrompt = e; });
    window.addEventListener("appinstalled", () => { state.deferredInstallPrompt = null; closeInstallModal(); showToast("已安装到主屏幕"); });
    const syncOnline = () => { const b = document.getElementById("offlineBanner"); if (b) b.hidden = navigator.onLine !== false; };
    window.addEventListener("online", syncOnline);
    window.addEventListener("offline", syncOnline);
    syncOnline();
  }

  // --- Main Render Dispatcher ---
  function renderCurrentView() {
    cleanupHomeTimers();
    cleanupGuideWidgets();
    window.TravelSubapps?.cleanupMapEngines?.();
    updateTopbarNav();
    renderDestinationList();
    const main = document.getElementById("mainContent");
    const subCtx = { manifest, guides, onOpenGuide: (id) => selectDestination(id), openApiModal, showToast, bindLightboxTriggers };

    if (state.view === "home") { document.title = "瑜游记 YuYouJi — 中国大陆与港澳旅行攻略"; renderHomeView(main); }
    else if (state.view === "workbench") { document.title = "出行决策工作台 · 瑜游记 YuYouJi"; renderWorkbenchView(main); }
    else if (state.view === "routes") { document.title = "热门成熟路线 · 瑜游记 YuYouJi"; renderRoutesView(main); }
    else if (state.view === "overview") { document.title = "全国路线图与更新日志 · 瑜游记"; renderOverviewView(main); }
    else if (state.view === "bookmarks") { document.title = "我的心愿单 · 瑜游记"; renderBookmarksView(main); }
    else if (["map", "food", "plan", "api"].includes(state.view) && window.TravelSubapps) {
      main.innerHTML = `<div class="subapp-shell" id="subappMount"></div>`;
      const mount = document.getElementById("subappMount");
      if (state.view === "map") { document.title = "3D 卫星地球与旅行地图 · 瑜游记"; window.TravelSubapps.renderMapSubapp(mount, subCtx); }
      if (state.view === "food") { document.title = "地道寻味图鉴 · 瑜游记"; window.TravelSubapps.renderFoodSubapp(mount, subCtx); }
      if (state.view === "plan") { document.title = "行程排期与预算 · 瑜游记"; window.TravelSubapps.renderPlanSubapp(mount, subCtx); }
      if (state.view === "api") { document.title = "开放数据 API · 瑜游记"; window.TravelSubapps.renderApiSubapp(mount, subCtx); }
    } else {
      const d = manifest.destinations.find((x) => x.id === state.selectedId);
      document.title = `${d?.name || "城市"}攻略 · 瑜游记 YuYouJi`;
      renderGuideView(main, state.selectedId);
    }
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  // --- Boot & Event Wiring ---
  function bindEvents() {
    document.getElementById("brandHomeBtn")?.addEventListener("click", () => navigateToSubsite("home"));
    document.getElementById("sidebarBrandBtn")?.addEventListener("click", () => { closeMobileSidebar(); navigateToSubsite("home"); });
    document.querySelectorAll("#ecosystemNav [data-view]").forEach((btn) => btn.addEventListener("click", () => navigateToSubsite(btn.dataset.view)));
    document.querySelectorAll("footer [data-footer-nav]").forEach((btn) => btn.addEventListener("click", () => navigateToSubsite(btn.dataset.footerNav)));
    document.getElementById("mobileTabbar")?.addEventListener("click", (e) => { const btn = e.target.closest("[data-tab]"); if (btn) navigateToSubsite(btn.dataset.tab); });

    // Directory Drawer (via footer link or '/' shortcut)
    document.getElementById("footerDirLink")?.addEventListener("click", openMobileSidebar);
    document.getElementById("closeSidebarBtn")?.addEventListener("click", closeMobileSidebar);
    document.getElementById("sidebarBackdrop")?.addEventListener("click", closeMobileSidebar);
    document.getElementById("regionChips")?.addEventListener("click", (e) => {
      const chip = e.target.closest("[data-region]"); if (!chip) return;
      state.regionFilter = chip.dataset.region; renderRegionChips(); renderDestinationList();
    });
    document.getElementById("statusFilterGroup")?.addEventListener("click", (e) => {
      const tab = e.target.closest("[data-status]"); if (!tab) return;
      state.statusFilter = tab.dataset.status;
      document.querySelectorAll(".status-tab").forEach((t) => { t.classList.toggle("active", t === tab); t.setAttribute("aria-selected", String(t === tab)); });
      renderDestinationList();
    });
    const searchInput = document.getElementById("searchInput");
    const clearSearchBtn = document.getElementById("clearSearchBtn");
    searchInput?.addEventListener("input", () => { state.searchQuery = searchInput.value.trim(); clearSearchBtn.hidden = !state.searchQuery; renderDestinationList(); });
    clearSearchBtn?.addEventListener("click", () => { searchInput.value = ""; state.searchQuery = ""; clearSearchBtn.hidden = true; renderDestinationList(); });
    document.getElementById("destinationList")?.addEventListener("click", (e) => { const btn = e.target.closest("[data-id]"); if (btn) selectDestination(btn.dataset.id); });
    document.getElementById("openOverviewBtn")?.addEventListener("click", () => { closeMobileSidebar(); navigateToSubsite("overview"); });
    document.getElementById("openBookmarksSidebarBtn")?.addEventListener("click", () => { closeMobileSidebar(); navigateToSubsite("bookmarks"); });
    document.getElementById("openInstallSidebarBtn")?.addEventListener("click", () => { closeMobileSidebar(); openInstallModal(); });

    // Place Detail Modal
    document.getElementById("closePlaceDetailBtn")?.addEventListener("click", () => { document.getElementById("placeDetailModal").hidden = true; });
    document.getElementById("placeDetailModal")?.addEventListener("click", (e) => { if (e.target.id === "placeDetailModal") e.currentTarget.hidden = true; });

    // Trip Drawer
    document.getElementById("openTripDrawerBtn")?.addEventListener("click", openTripDrawer);
    document.getElementById("closeTripDrawerBtn")?.addEventListener("click", closeTripDrawer);
    document.getElementById("drawerBackdrop")?.addEventListener("click", closeTripDrawer);
    document.getElementById("clearTripBtn")?.addEventListener("click", () => {
      const plans = getTripPlans(); delete plans[state.drawerCityId]; saveTripPlans(plans); state.sharedTripBanner = null; renderTripDrawer(); showToast("已清空当前城市行程");
    });
    document.getElementById("shareTripLinkBtn")?.addEventListener("click", () => {
      const cur = (state.sharedTripBanner && state.sharedTripBanner.cityId === state.drawerCityId)
        ? state.sharedTripBanner.plan
        : getTripPlans()[state.drawerCityId];
      copyTripShareLink(state.drawerCityId, cur);
    });
    document.getElementById("saveTripPosterBtn")?.addEventListener("click", () => {
      const cur = (state.sharedTripBanner && state.sharedTripBanner.cityId === state.drawerCityId)
        ? state.sharedTripBanner.plan
        : getTripPlans()[state.drawerCityId];
      if (!cur) { showToast("当前没有可生成长图的行程"); return; }
      openTripPosterModal(state.drawerCityId, cur);
    });
    document.getElementById("closeTripPosterBtn")?.addEventListener("click", () => { document.getElementById("tripPosterModal").hidden = true; });
    document.getElementById("tripPosterModal")?.addEventListener("click", (e) => { if (e.target.id === "tripPosterModal") e.currentTarget.hidden = true; });
    document.getElementById("copyTripShareFromPosterBtn")?.addEventListener("click", () => {
      if (state.posterShareUrl) {
        navigator.clipboard?.writeText(state.posterShareUrl).catch(() => {});
        showToast("已复制行程分享链接");
      }
    });
    document.getElementById("openFullPlannerBtn")?.addEventListener("click", () => { closeTripDrawer(); navigateToSubsite("plan"); });
    document.getElementById("exportTripPdfBtn")?.addEventListener("click", () => window.print());

    // Wishlist Modal
    document.getElementById("openWishlistBtn")?.addEventListener("click", () => { renderWishlistModal(); document.getElementById("wishlistModal").hidden = false; });
    document.getElementById("closeWishlistModalBtn")?.addEventListener("click", () => { document.getElementById("wishlistModal").hidden = true; });
    document.getElementById("wishlistDoneBtn")?.addEventListener("click", () => { document.getElementById("wishlistModal").hidden = true; });
    document.getElementById("wishlistOpenFullBtn")?.addEventListener("click", () => { document.getElementById("wishlistModal").hidden = true; navigateToSubsite("bookmarks"); });
    document.getElementById("wishlistModal")?.addEventListener("click", (e) => { if (e.target.id === "wishlistModal") e.currentTarget.hidden = true; });

    // Footer & App/API Modals
    document.getElementById("footerOverviewLink")?.addEventListener("click", () => navigateToSubsite("overview"));
    document.getElementById("footerApiPortalLink")?.addEventListener("click", (e) => { if (!isProdApexOrSubdomain()) { e.preventDefault(); navigateToSubsite("api"); } });
    document.getElementById("footerApiDiagLink")?.addEventListener("click", openApiModal);
    document.getElementById("footerInstallBtn")?.addEventListener("click", openInstallModal);
    document.getElementById("openInstallTopBtn")?.addEventListener("click", openInstallModal);
    document.getElementById("closeInstallModalBtn")?.addEventListener("click", closeInstallModal);
    document.getElementById("closeInstallDoneBtn")?.addEventListener("click", closeInstallModal);
    document.getElementById("installModal")?.addEventListener("click", (e) => { if (e.target.id === "installModal") closeInstallModal(); });
    document.getElementById("triggerNativeInstallBtn")?.addEventListener("click", async () => { if (!state.deferredInstallPrompt) return; state.deferredInstallPrompt.prompt(); await state.deferredInstallPrompt.userChoice; state.deferredInstallPrompt = null; closeInstallModal(); });
    document.getElementById("printGuideBtn")?.addEventListener("click", () => window.print());

    document.getElementById("closeApiModalBtn")?.addEventListener("click", closeApiModal);
    document.getElementById("apiModal")?.addEventListener("click", (e) => {
      if (e.target.id === "apiModal") closeApiModal();
      const pingBtn = e.target.closest("[data-ping-provider]");
      if (pingBtn) runSinglePing(pingBtn.dataset.pingProvider);
    });
    document.getElementById("testAllApisBtn")?.addEventListener("click", async () => {
      const draft = readDraftApiConfig();
      const targets = ["open-meteo", "fx", "wiki"];
      if (draft.amapKey || window.TravelApiConnectors.hasProviderKey("amapKey")) targets.push("amap");
      if (draft.googlePlacesKey || window.TravelApiConnectors.hasProviderKey("googlePlacesKey")) targets.push("google");
      if (draft.tripadvisorKey || window.TravelApiConnectors.hasProviderKey("tripadvisorKey")) targets.push("tripadvisor");
      await Promise.all(targets.map((p) => runSinglePing(p)));
    });
    document.getElementById("saveApiConfigBtn")?.addEventListener("click", () => {
      window.TravelApiConnectors.saveConfig(readDraftApiConfig()); closeApiModal(); showToast("API 配置已保存");
      if (state.view === "guide" && guides[state.selectedId]) hydrateAsideLiveApis(guides[state.selectedId]);
    });
    document.getElementById("syncServerKeysBtn")?.addEventListener("click", async () => {
      const draft = readDraftApiConfig(); window.TravelApiConnectors.saveConfig(draft);
      const res = await window.TravelApiConnectors.saveKeysToLocalServer(draft);
      showToast(res?.ok ? "已同步保存至本机配置" : (res?.message || "写入失败"));
    });
    document.getElementById("resetApiConfigBtn")?.addEventListener("click", () => { window.TravelApiConnectors.resetConfig(); closeApiModal(); showToast("已恢复默认配置"); });

    // Lightbox & Keyboard
    document.getElementById("lightboxCloseBtn")?.addEventListener("click", closeLightbox);
    document.getElementById("lightboxPrevBtn")?.addEventListener("click", () => openLightbox(state.lightboxIndex - 1));
    document.getElementById("lightboxNextBtn")?.addEventListener("click", () => openLightbox(state.lightboxIndex + 1));
    document.getElementById("lightbox")?.addEventListener("click", (e) => { if (e.target.id === "lightbox") closeLightbox(); });
    const onRouteSync = () => {
      const next = detectInitialRoute(false);
      state.view = next.view;
      if (next.sharedTrip) {
        state.sharedTripBanner = next.sharedTrip;
        state.selectedId = next.cityId;
        state.drawerCityId = next.cityId;
        state.cityTab = "spots";
      } else if (next.cityId) {
        state.selectedId = next.cityId;
        state.cityTab = "spots";
      }
      state.citySubdomain = next.citySubdomain;
      renderCurrentView();
      if (next.sharedTrip) openTripDrawer();
    };
    window.addEventListener("hashchange", onRouteSync);
    window.addEventListener("popstate", onRouteSync);
    document.addEventListener("keydown", (e) => {
      const lbOpen = !document.getElementById("lightbox").hidden;
      const modalOpen = !document.getElementById("apiModal").hidden || !document.getElementById("installModal").hidden || !document.getElementById("wishlistModal").hidden || !document.getElementById("placeDetailModal").hidden || !document.getElementById("tripPosterModal").hidden;
      if (e.key === "Escape") {
        if (lbOpen) closeLightbox();
        else {
          document.getElementById("placeDetailModal").hidden = true;
          document.getElementById("tripPosterModal").hidden = true;
          closeApiModal(); closeInstallModal();
          document.getElementById("wishlistModal").hidden = true;
          closeTripDrawer(); closeMobileSidebar();
        }
      } else if (lbOpen && e.key === "ArrowLeft") openLightbox(state.lightboxIndex - 1);
      else if (lbOpen && e.key === "ArrowRight") openLightbox(state.lightboxIndex + 1);
      else if (e.key === "/" && !lbOpen && !modalOpen && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName || "")) {
        e.preventDefault(); openMobileSidebar(); setTimeout(() => searchInput?.focus(), 60);
      }
    });
  }

  const metaEl = document.getElementById("footerBuiltMeta");
  if (metaEl) metaEl.textContent = `数据更新：${manifest.stats.builtAt} · ${manifest.stats.unlockedCount} 城已完结`;

  renderSidebarStats();
  renderRegionChips();
  setupPwaSupport();
  bindEvents();
  syncHeaderCounts();
  renderCurrentView();
  if (state.sharedTripBanner) {
    setTimeout(() => openTripDrawer(), 120);
  }
})();
