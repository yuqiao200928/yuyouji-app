/**
 * 瑜游记 YuYouJi — 商业版定稿 A+B 主应用（独立分支 rsi/ui-commercial-ab）
 * - 方案 A（#home）：Subframe 人文杂志与灵感探索首页
 * - 方案 B（#workbench）：Google Stitch 出行决策工作台
 * - 城市详情页（#<cityId> / #city/<cityId>）：Subframe 双栏转化架构 + 实时天气/AQI/汇率/百科/高德 POI/互动路线地图
 * - 行程抽屉（#tripDrawer）与 plan.yuyouji.app 共用 yuyouji_trip_plans_v1，收藏共用 shanhai_travel_bookmarks_v1
 */

(function () {
  const BOOKMARK_KEY = "shanhai_travel_bookmarks_v1";
  const NOTES_KEY = "shanhai_travel_notes_v1";
  const PLAN_STATE_KEY = "yuyouji_trip_plans_v1";
  const WALKS_URL = "https://walks.yuyouji.app/";

  const DATA = window.TRAVEL_ATLAS_DATA;
  if (!DATA || !DATA.manifest) {
    document.getElementById("mainContent").innerHTML =
      '<div class="subapp-shell"><div class="empty-state-com">数据未加载：请先运行 <code>python3 scripts/build_site.py</code> 生成 <code>data/bundle.js</code>。</div></div>';
    return;
  }

  const manifest = DATA.manifest;
  const guides = DATA.guides || {};
  let activeRouteMapCtrl = null;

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

  function detectInitialRoute() {
    const host = window.location.hostname.toLowerCase();
    const sub = host.endsWith(".yuyouji.app") ? host.slice(0, -".yuyouji.app".length) : "";
    const path = window.location.pathname.replace(/\/+$/, "");
    const params = new URLSearchParams(window.location.search);
    const siteParam = (params.get("site") || "").toLowerCase();
    const hash = decodeURIComponent((window.location.hash || "").replace(/^#/, ""));

    if (sub === "map" || path === "/map" || siteParam === "map" || hash === "map") {
      return { view: "map", cityId: null, citySubdomain: null };
    }
    if (sub === "food" || path === "/food" || siteParam === "food" || hash === "food") {
      return { view: "food", cityId: null, citySubdomain: null };
    }
    if (sub === "plan" || path === "/plan" || siteParam === "plan" || hash === "plan") {
      return { view: "plan", cityId: null, citySubdomain: null };
    }
    if (sub === "api" || path === "/api-docs" || siteParam === "api" || hash === "api") {
      return { view: "api", cityId: null, citySubdomain: null };
    }
    if (hash === "workbench") return { view: "workbench", cityId: null, citySubdomain: null };
    if (hash === "routes") return { view: "routes", cityId: null, citySubdomain: null };
    if (hash === "overview") return { view: "overview", cityId: null, citySubdomain: null };
    if (hash === "bookmarks") return { view: "bookmarks", cityId: null, citySubdomain: null };
    if (hash === "home") return { view: "home", cityId: null, citySubdomain: null };
    if (hash.startsWith("city/")) {
      const cid = hash.slice(5);
      if (manifest.destinations.some((d) => d.id === cid)) {
        return { view: "guide", cityId: cid, citySubdomain: null };
      }
    }
    if (sub && CITY_SUBDOMAIN_MAP[sub]) {
      return { view: "guide", cityId: CITY_SUBDOMAIN_MAP[sub], citySubdomain: `${sub}.yuyouji.app` };
    }
    const pathSlug = path.replace(/^\/+/, "").toLowerCase();
    if (pathSlug && CITY_SUBDOMAIN_MAP[pathSlug]) {
      return { view: "guide", cityId: CITY_SUBDOMAIN_MAP[pathSlug], citySubdomain: null };
    }
    if (hash && manifest.destinations.some((d) => d.id === hash)) {
      return { view: "guide", cityId: hash, citySubdomain: null };
    }
    return { view: "home", cityId: null, citySubdomain: null };
  }

  function pickInitialDestination() {
    const inProgress = manifest.destinations.find((d) => d.status === "in-progress");
    if (inProgress) return inProgress.id;
    const completed = manifest.destinations.find((d) => d.status === "completed");
    if (completed) return completed.id;
    return manifest.destinations[0]?.id || "suzhou";
  }

  const initialRoute = detectInitialRoute();

  const state = {
    view: initialRoute.view, // home | workbench | routes | guide | map | food | plan | api | overview | bookmarks
    selectedId: initialRoute.cityId || (guides.suzhou ? "suzhou" : pickInitialDestination()),
    citySubdomain: initialRoute.citySubdomain,
    regionFilter: "全部",
    statusFilter: "all",
    searchQuery: "",
    // Home (Plan A - Subframe)
    homeSearch: "",
    homeIntent: "all",
    homeRegion: "全部",
    homeExpandedAll: false,
    // Workbench (Plan B - Google Stitch)
    wbDays: "all",
    wbBudget: "all",
    wbRegion: "全部",
    wbSeason: "all",
    wbSelectedId: guides.suzhou ? "suzhou" : pickInitialDestination(),
    // Routes
    routeRegion: "全部",
    // Guide Detail (Subframe)
    landmarkCategory: "全部",
    reviewPlatform: "全部",
    tripStartDate: defaultNextSaturday(),
    tripTravelers: "2",
    drawerCityId: guides.suzhou ? "suzhou" : pickInitialDestination(),
    liveReviewsByCity: {},
    extraLivePhotosByCity: {},
    weatherCache: {},
    lightboxItems: [],
    lightboxIndex: 0,
    deferredInstallPrompt: null,
  };

  // --- Utilities ---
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
    if (/^(https?:\/\/|\/api\/|assets\/|\.\/)/i.test(s)) return s;
    return "";
  }

  function cleanMd(str) {
    return String(str ?? "").replace(/\*\*/g, "").trim();
  }

  function shortLead(t, len = 18) {
    const s = cleanMd(t);
    const h = s.split(/[（(；]/, 1)[0].trim();
    return h.length > len ? `${h.slice(0, len)}…` : h || "详见正文";
  }

  function shortPlaceName(str) {
    const s = cleanMd(str).split(/[（(]/, 1)[0].trim();
    return s.length > 14 ? `${s.slice(0, 14)}…` : s;
  }

  function shortPrice(str) {
    const s = cleanMd(str).split(/[（(；]/, 1)[0].trim();
    return s.length > 13 ? `${s.slice(0, 13)}…` : s || "丰俭由人";
  }

  function shortTicketBadge(t) {
    const s = cleanMd(t);
    if (/免费/.test(s)) return "免费预约";
    const m = s.match(/¥\s*\d+(?:\s*[-–~]\s*\d+)?/);
    if (m) return `门票 ${m[0].replace(/\s+/g, "")}`;
    return shortLead(s, 10);
  }

  function shortPhotoSpot(t) {
    const s = cleanMd(t).replace(/^①\s*/, "").split(/[②；]/, 1)[0].trim();
    return s.length > 36 ? `${s.slice(0, 36)}…` : s;
  }

  function shortTransport(t) {
    const s = cleanMd(t).split(/[：:①；]/, 1)[0].replace(/攻略别搞混|别搞混/g, "").trim();
    return s.length > 16 ? `${s.slice(0, 16)}…` : s || "地铁 + 步行优先";
  }

  function renderMiniQrSvg() {
    const pattern = [
      "111010111",
      "101001101",
      "111010111",
      "000101000",
      "101110101",
      "010011010",
      "111010101",
      "101001011",
      "111011101",
    ];
    const cells = [];
    for (let r = 0; r < pattern.length; r++) {
      for (let c = 0; c < pattern[r].length; c++) {
        if (pattern[r][c] === "1") {
          cells.push(`<rect x="${c * 6 + 3}" y="${r * 6 + 3}" width="5" height="5" rx="0.8" fill="#18181b"/>`);
        }
      }
    }
    return `<svg viewBox="0 0 60 60" role="img" aria-label="yuyouji.app 下载入口图标"><rect width="60" height="60" fill="#ffffff"/>${cells.join("")}</svg>`;
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 2700);
  }

  // --- Shared Persistence (Synced with legacy main site & subapps) ---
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
      showToast(saved ? `已将「${name}」加入心愿单` : `已从心愿单移除「${name}」`);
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
    showToast("个人旅行笔记已保存至本机");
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

  function applyCityRouteToPlan(cityId, routeIndex, meta) {
    const g = guides[cityId];
    if (!g) return;
    const dest = manifest.destinations.find((d) => d.id === cityId) || {};
    const routes = g.itineraries?.routes || [];
    const plans = getTripPlans();
    const days = {};
    if (routeIndex != null && routes[routeIndex]) {
      const rt = routes[routeIndex];
      days[1] = (rt.stops || []).map((st) => ({
        time: st.time || "09:00",
        place: st.place,
        note: cleanMd(st.detail || "").slice(0, 60),
        type: "路线推荐",
      }));
    } else if (routes.length) {
      routes.slice(0, 3).forEach((rt, idx) => {
        days[idx + 1] = (rt.stops || []).map((st) => ({
          time: st.time || "09:00",
          place: st.place,
          note: cleanMd(st.detail || "").slice(0, 60),
          type: "路线推荐",
        }));
      });
    } else {
      days[1] = (g.landmarks?.items || []).slice(0, 4).map((lm, i) => ({
        time: `${9 + i * 2}:00`,
        place: lm.name,
        note: `${lm.district || ""} · ${cleanMd(lm.recommendedDuration || "")}`,
        type: "景点",
      }));
    }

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
    state.drawerCityId = cityId;
    openTripDrawer();
    showToast(`已生成「${g.name}」${dayCount} 日行程（${chosenDate} · ${chosenOpt.label}）`);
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
      suzhou: "☀️ 9°C 晴", "hong-kong": "☁️ 19°C 多云", macau: "☀️ 20°C 晴",
      quanzhou: "☀️ 17°C 晴", harbin: "❄️ 小雪 -14°C", xiamen: "☀️ 18°C 晴",
      beijing: "☀️ 2°C 晴", shanghai: "☁️ 10°C 多云", chengdu: "☁️ 11°C 阴",
      xian: "☁️ 4°C 多云", shunde: "☀️ 20°C 晴", guangzhou: "☁️ 19°C 多云",
      yangzhou: "☀️ 8°C 晴", qingdao: "☀️ 4°C 晴", lhasa: "☀️ 6°C 晴",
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
        const val = `${w.current.icon || ""} ${w.current.temp}°C ${w.current.label || ""}`.trim();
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
    if (viewName === "home") {
      state.citySubdomain = null;
      if (history.replaceState) history.replaceState(null, "", window.location.pathname + window.location.search);
    } else if (viewName === "guide") {
      state.selectedId = state.selectedId || pickInitialDestination();
      if (history.replaceState) history.replaceState(null, "", `#${encodeURIComponent(state.selectedId)}`);
    } else if (history.replaceState) {
      history.replaceState(null, "", `#${viewName}`);
    }
    renderCurrentView();
  }

  function selectDestination(cityId) {
    state.selectedId = cityId;
    state.view = "guide";
    state.landmarkCategory = "全部";
    state.reviewPlatform = "全部";
    if (history.replaceState) history.replaceState(null, "", `#${encodeURIComponent(cityId)}`);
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
    const bc = document.getElementById("breadcrumb");
    if (bc) bc.textContent = state.view;
    syncHeaderCounts();
  }

  // --- Directory Sidebar Drawer ---
  function renderSidebarStats() {
    const s = manifest.stats;
    const pct = s.totalPlanned ? Math.max(4, Math.round((s.unlockedCount / s.totalPlanned) * 100)) : 0;
    document.getElementById("sidebarStats").innerHTML = `
      <div class="mini-progress-top">
        <span>合集收录进度</span>
        <strong>${s.unlockedCount} / ${s.totalPlanned} 站</strong>
      </div>
      <div class="mini-progress-bar">
        <div class="mini-progress-fill" style="width:${pct}%"></div>
      </div>
      <div class="mini-stat-pills">
        <span>📍 ${s.totalLandmarks} 打卡点</span>
        <span>🍜 ${s.totalFoods} 美食</span>
        <span>💬 ${s.totalReviews} 口碑</span>
      </div>`;
  }

  function renderRegionChips() {
    const container = document.getElementById("regionChips");
    const regions = ["全部", ...(manifest.regions || [])];
    container.innerHTML = regions
      .map((r) => `<button class="region-chip ${state.regionFilter === r ? "active" : ""}" data-region="${esc(r)}">${esc(r)}</button>`)
      .join("");
  }

  function statusBadgeHtml(dest) {
    if (dest.status === "completed") return '<span class="dest-status-badge completed">✓ 已完结</span>';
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
      container.innerHTML = `<div class="empty-live-box" style="margin:8px 4px;padding:18px 12px;">没有找到匹配的城市或关键词<br/>试试清空筛选条件</div>`;
      return;
    }

    container.innerHTML = filtered
      .map((d) => {
        const isActive = state.view === "guide" && state.selectedId === d.id;
        return `
          <button class="dest-item ${d.status} ${isActive ? "active" : ""}" data-id="${esc(d.id)}">
            <div class="dest-item-top">
              <div class="dest-title-wrap">
                <span class="dest-order">${String(d.order).padStart(2, "0")}</span>
                <span class="dest-name">${esc(d.name)}</span>
                <span class="dest-region-tag">${esc(d.region)}</span>
              </div>
              ${statusBadgeHtml(d)}
            </div>
            <div class="dest-tagline">${esc(d.tagline || "")}</div>
          </button>`;
      })
      .join("");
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
  // VIEW 1: 方案 A · Subframe 探索目的地首页
  // =========================================================================
  function renderHomeView(main) {
    const unlocked = getUnlockedDestinations();
    const s = manifest.stats;
    const featuredIds = ["suzhou", "hong-kong", "quanzhou", "harbin"];
    const q = state.homeSearch.trim().toLowerCase();
    const isFiltering = !!q || state.homeIntent !== "all" || state.homeRegion !== "全部";

    let shelfCities = isFiltering
      ? unlocked.filter((d) => {
          if (state.homeRegion !== "全部" && d.region !== state.homeRegion) return false;
          if (!matchesIntent(d, state.homeIntent)) return false;
          if (q && !citySearchText(d).includes(q)) return false;
          return true;
        })
      : state.homeExpandedAll
      ? unlocked
      : featuredIds.map((id) => unlocked.find((d) => d.id === id)).filter(Boolean);

    if (!isFiltering && !state.homeExpandedAll && shelfCities.length < 4) {
      shelfCities = unlocked.slice(0, 4);
    }

    const heroBg = safeUrl(guides.beijing?.hero?.image || guides.suzhou?.hero?.image || unlocked[0]?.heroImage);

    // 3 Curated Photo-Header Route Cards
    const routeCards = ["suzhou", "hong-kong", "quanzhou"]
      .map((id) => {
        const dest = unlocked.find((d) => d.id === id);
        const g = guides[id];
        if (!g) return null;
        const rts = g.itineraries?.routes || [];
        const totalStops = rts.reduce((n, r) => n + (r.stops?.length || 0), 0);
        return { id, dest, g, rts, totalStops };
      })
      .filter(Boolean);

    // Food Feature + 1-4 Leaderboard
    const foodCards = ["shunde", "suzhou", "hong-kong", "xian"]
      .map((id) => {
        const dest = unlocked.find((d) => d.id === id);
        const g = guides[id];
        const f = g?.foods?.items?.[0];
        if (!g || !f) return null;
        return { id, dest, g, f, totalFoods: g.foods.items.length };
      })
      .filter(Boolean);
    const featureFood = foodCards[0];

    main.innerHTML = `
      <!-- Subframe Rounded Left-Aligned Hero -->
      <div class="hero-outer">
        <section class="hero-subframe-card">
          ${heroBg ? `<img class="hero-bg-img" src="${esc(heroBg)}" alt="山海风景" />` : ""}
          <div class="hero-bg-scrim"></div>
          <div class="hero-inner-left">
            <h1>去哪开启下一段山海？</h1>
            <p class="hero-sub">覆盖中国大陆与港澳 ${s.totalPlanned} 座城市 · ${s.totalLandmarks} 处实测出片机位 · ${s.totalFoods} 家本地口碑老店</p>
            <form class="hero-search-bar" id="homeSearchForm">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/>
              </svg>
              <input type="search" id="homeSearchInput" value="${esc(state.homeSearch)}" placeholder="搜索目的地、景点、地道美食…" />
              <button type="submit" class="btn-persimmon">开始探索</button>
            </form>
            <div class="hero-intent-row">
              ${[
                ["all", "当季精选"],
                ["snow", "冬日避寒与冰雪"],
                ["weekend", "周末高铁 2 日"],
                ["history", "千年古都人文"],
                ["food", "美食特种兵"],
                ["hkmo", "港澳直达"],
              ].map(([k, lbl]) => `<button type="button" class="intent-pill ${state.homeIntent === k ? "active" : ""}" data-intent="${k}">${lbl}</button>`).join("")}
            </div>
          </div>
        </section>
      </div>

      <!-- Shelf 1: 当季热推目的地 -->
      <section class="section-wrap">
        ${isFiltering ? `
          <div class="inline-search-results">
            <span>已为你筛选出 <strong>${shelfCities.length}</strong> 座匹配目的地${q ? `（关键词：${esc(state.homeSearch)}）` : ""}</span>
            <button type="button" class="btn-secondary-com btn-sm-com" id="clearHomeFilterBtn">清除筛选</button>
          </div>` : ""}
        <div class="section-head-com">
          <div>
            <h2>${isFiltering ? "匹配的目的地" : "当季热推目的地"}</h2>
            <p>结合当月气候、门票预约难度与本地食宿口碑精选</p>
          </div>
          <div style="display:flex;gap:14px;align-items:center;flex-wrap:wrap;">
            <button type="button" class="section-more-btn" id="toggleAllHomeCitiesBtn">${state.homeExpandedAll ? "收起至精选 4 城" : `查看全部 ${unlocked.length} 城`}</button>
            <button type="button" class="section-more-btn" data-nav="workbench">进入出行决策台 →</button>
          </div>
        </div>
        ${(state.homeExpandedAll || isFiltering) ? `
          <div class="home-region-pills">
            ${["全部", ...(manifest.regions || [])].map((r) =>
              `<button type="button" class="wb-pill ${state.homeRegion === r ? "active" : ""}" data-home-region="${esc(r)}">${esc(r)}</button>`
            ).join("")}
          </div>` : ""}
        ${shelfCities.length
          ? `<div class="dest-grid-4">${shelfCities.map(renderDestCard).join("")}</div>`
          : `<div class="empty-state-com">暂未匹配到相关城市，试试清空筛选或进入「出行决策台」查看全部 ${unlocked.length} 座城市。</div>`}
      </section>

      <!-- Shelf 2: 一键抄作业 · 热门成熟路线 -->
      <section class="section-wrap">
        <div class="section-head-com">
          <div>
            <h2>一键抄作业 · 热门成熟路线</h2>
            <p>每天的站点、交通与用餐节奏已排好，套用后可在行程单自由调整</p>
          </div>
          <button type="button" class="section-more-btn" data-nav="routes">更多路线 →</button>
        </div>
        <div class="route-grid-3">
          ${routeCards.map(({ id, dest, g, rts, totalStops }) => {
            const coverImg = safeUrl(g.hero?.image || dest?.heroImage);
            return `
              <article class="route-template-card">
                <div class="route-photo-head" data-open-city="${esc(id)}">
                  ${coverImg ? `<img loading="lazy" decoding="async" src="${esc(coverImg)}" alt="${esc(g.name)}经典路线" />` : ""}
                  <span class="route-photo-badge">${totalStops} 个实测站点</span>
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
                    <span class="route-pace-txt">${esc(cleanMd(rts[0]?.pace || "地铁 + 步行串联"))}</span>
                    <button type="button" class="btn-pine btn-sm-com" data-apply-route="${esc(id)}">套用路线</button>
                  </div>
                </div>
              </article>`;
          }).join("")}
        </div>
      </section>

      <!-- Shelf 3: 本地人吃出来的老字号风味榜 -->
      <section class="section-wrap">
        <div class="section-head-com">
          <div>
            <h2>本地人吃出来的老字号风味榜</h2>
            <p>拒绝网红营销店，收录 ${s.totalFoods} 家本地口碑老铺与必点招牌</p>
          </div>
          <button type="button" class="section-more-btn" data-nav="food">查看完整 ${s.totalFoods} 家 →</button>
        </div>
        <div class="food-split-grid">
          ${featureFood ? `
            <article class="food-feature-card" data-open-city="${esc(featureFood.id)}" data-scroll-sec="sec-foods">
              <img loading="lazy" decoding="async" src="${esc(safeUrl(featureFood.f.image || featureFood.g.hero?.image))}" alt="${esc(featureFood.f.name)}" />
              <div class="food-feature-scrim"></div>
              <div class="food-feature-overlay">
                <span class="food-feature-kicker">当季风味代表 · ${esc(featureFood.g.name)}</span>
                <h3>${esc(shortPlaceName(featureFood.f.name))}</h3>
                <p>${esc(cleanMd(featureFood.f.localVerdict || featureFood.f.description || ""))}</p>
              </div>
            </article>` : ""}
          <div class="food-leaderboard">
            ${foodCards.map(({ id, dest, g, f, totalFoods }, idx) => `
              <article class="food-leader-row" data-open-city="${esc(id)}" data-scroll-sec="sec-foods">
                <span class="food-leader-rank">${idx + 1}</span>
                <img class="food-leader-thumb" loading="lazy" decoding="async" src="${esc(safeUrl(f.image || g.hero?.image))}" alt="${esc(f.name)}" />
                <div class="food-leader-info">
                  <h3>${esc(g.name)} · ${esc(shortPlaceName(f.name))}</h3>
                  <p>${esc(cleanMd(f.localVerdict || f.description || ""))}</p>
                </div>
                <div class="food-leader-right">
                  <strong>${esc(shortPrice(f.avgPrice))}</strong>
                  <span>${dest ? `${cityRating(dest)}分` : "口碑"} · ${totalFoods} 家</span>
                </div>
              </article>`).join("")}
          </div>
        </div>

        <!-- App Download Banner -->
        <div class="app-banner">
          <div>
            <div class="app-banner-kicker">全平台离线随行体验 · yuyouji.app</div>
            <h2>瑜游记 App · 高铁飞行离线随时看</h2>
            <p>路线、机位与老店营业时段提前缓存至手机，进山、过隧道、坐飞机时也能照着走。</p>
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

    main.querySelector("#homeSearchForm")?.addEventListener("submit", (e) => {
      e.preventDefault();
      state.homeSearch = main.querySelector("#homeSearchInput").value;
      renderHomeView(main);
    });
    main.querySelector("#clearHomeFilterBtn")?.addEventListener("click", () => {
      state.homeSearch = "";
      state.homeIntent = "all";
      state.homeRegion = "全部";
      renderHomeView(main);
    });
    main.querySelector("#toggleAllHomeCitiesBtn")?.addEventListener("click", () => {
      state.homeExpandedAll = !state.homeExpandedAll;
      renderHomeView(main);
    });
    main.querySelectorAll("[data-home-region]").forEach((btn) =>
      btn.addEventListener("click", () => {
        state.homeRegion = btn.dataset.homeRegion;
        renderHomeView(main);
      })
    );
    main.querySelectorAll("[data-intent]").forEach((btn) =>
      btn.addEventListener("click", () => {
        state.homeIntent = btn.dataset.intent;
        renderHomeView(main);
      })
    );
    bindCommonActions(main);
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
    const selCity = guides[state.wbSelectedId] || guides[unlocked[0]?.id];
    const selRoutes = selCity?.itineraries?.routes || [];

    const proj = (lat, lng) => {
      const x = 36 + ((lng - 75) / (132 - 75)) * 288;
      const y = 26 + ((51 - lat) / (51 - 19)) * 188;
      return [Math.max(20, Math.min(340, x)), Math.max(20, Math.min(220, y))];
    };
    const [sx, sy] = proj(selCity?.geo?.lat || 31.3, selCity?.geo?.lng || 120.6);
    const selDestObj = unlocked.find((d) => d.id === state.wbSelectedId) || unlocked[0];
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
              <p>按天数、预算、区域与当季气候快速对比 ${unlocked.length} 座已上线目的地，一键生成可执行行程</p>
            </div>
            <div class="wb-panel-actions">
              <span class="badge-soft-jade">已匹配 ${filtered.length} 座城市</span>
              <button type="button" class="btn-secondary-com btn-sm-com" id="wbResetBtn">↻ 重置条件</button>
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
                <option value="全部">全部八大区域（${unlocked.length} 城）</option>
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
              : `<div class="empty-state-com" style="grid-column:1/-1;">当前筛选组合下暂无匹配城市，请点击右上角「重置条件」。</div>`}
          </div>

          <aside class="wb-preview-card">
            <div class="wb-preview-head">
              <h3>区域足迹与路线预览</h3>
              <span>点击城市切换</span>
            </div>
            <div class="wb-map-box">
              <svg class="wb-map-svg" viewBox="0 0 360 240" role="img" aria-label="中国大陆与港澳城市坐标分布图">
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

    main.querySelectorAll("[data-wb-days]").forEach((btn) =>
      btn.addEventListener("click", () => { state.wbDays = btn.dataset.wbDays; renderWorkbenchView(main); })
    );
    main.querySelectorAll("[data-wb-budget]").forEach((btn) =>
      btn.addEventListener("click", () => { state.wbBudget = btn.dataset.wbBudget; renderWorkbenchView(main); })
    );
    main.querySelectorAll("[data-wb-season]").forEach((btn) =>
      btn.addEventListener("click", () => { state.wbSeason = btn.dataset.wbSeason; renderWorkbenchView(main); })
    );
    main.querySelector("#wbRegionSelect")?.addEventListener("change", (e) => {
      state.wbRegion = e.target.value; renderWorkbenchView(main);
    });
    main.querySelector("#wbResetBtn")?.addEventListener("click", () => {
      state.wbDays = "all"; state.wbBudget = "all"; state.wbRegion = "全部"; state.wbSeason = "all";
      renderWorkbenchView(main);
    });
    main.querySelectorAll("[data-wb-select]").forEach((el) =>
      el.addEventListener("click", (e) => {
        if (e.target.closest("button")) return;
        state.wbSelectedId = el.dataset.wbSelect;
        renderWorkbenchView(main);
      })
    );
    bindCommonActions(main);

    filtered.slice(0, 6).forEach(async (d) => {
      if (state.weatherCache[d.id]) return;
      const w = await fetchQuickWeatherBadge(d.id);
      if (w) {
        const badge = main.querySelector(`[data-weather-badge="${d.id}"]`);
        if (badge) badge.textContent = w;
      }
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
            <p>汇集 ${unlocked.length} 座城市的实地动线模版，点击「套用路线」即可写入个人行程单</p>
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
                <div class="route-photo-head" data-open-city="${esc(d.id)}" data-scroll-sec="sec-itinerary">
                  ${coverImg ? `<img loading="lazy" decoding="async" src="${esc(coverImg)}" alt="${esc(d.name)}路线" />` : ""}
                  <span class="route-photo-badge">${totalStops} 个实测站点</span>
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
                    <button type="button" class="section-more-btn" data-open-city="${esc(d.id)}" data-scroll-sec="sec-itinerary">查看详情</button>
                    <button type="button" class="btn-pine btn-sm-com" data-apply-route="${esc(d.id)}">套用路线</button>
                  </div>
                </div>
              </article>`;
          }).join("")}
        </div>
      </div>`;
    main.querySelector("#routeRegionFilter")?.addEventListener("change", (e) => {
      state.routeRegion = e.target.value; renderRoutesView(main);
    });
    bindCommonActions(main);
  }

  // =========================================================================
  // VIEW 4: Subframe 商业版双栏城市攻略详情页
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
    const tocCountEl = document.getElementById("tocReviewCount");
    if (tocCountEl) tocCountEl.textContent = String(allReviews.length);

    if (rowEl) {
      rowEl.innerHTML = platforms
        .map((p) => `<button class="filter-pill ${state.reviewPlatform === p ? "active" : ""}" data-rev-platform="${esc(p)}">${esc(p)}</button>`)
        .join("");
    }

    const toggleWrapEl = document.getElementById("reviewsToggleRow");
    if (gridEl) {
      gridEl.innerHTML = visibleReviews
        .map((rev, idx) => {
          const hasProsCons = (rev.pros && rev.pros.length) || (rev.cons && rev.cons.length);
          const srcUrl = safeUrl(rev.sourceUrl);
          const reactKey = `rev:${guide.id}:${rev.id || idx}:${rev.target || ""}`;
          const liked = window.TravelInteractive ? window.TravelInteractive.isReacted(reactKey) : false;
          const isExtra = idx >= 4;
          return `
            <div class="review-card"${isExtra ? " hidden data-extra-review" : ""}>
              <div class="review-top">
                <span class="platform-badge ${platformClass(rev.platform)}">${esc(rev.platform)}</span>
                <div style="display:flex;align-items:center;gap:6px;">
                  <span class="review-rating">★ ${esc(rev.rating || "-")} / 5</span>
                  ${rev.isUserOwn ? `<button class="btn ghost btn-xs" data-del-urev="${esc(rev.id)}">删除</button>` : ""}
                </div>
              </div>
              <div class="review-target">${esc(rev.target || "")}</div>
              <blockquote class="review-quote is-clamped" title="点击展开或收起全文">“${esc(cleanMd(rev.quote || ""))}”</blockquote>
              ${hasProsCons ? `
                <div class="pros-cons-grid">
                  <div class="pros-box"><strong>👍 好评亮点</strong><ul>${(rev.pros || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>
                  <div class="cons-box"><strong>⚠️ 槽点避坑</strong><ul>${(rev.cons || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>
                </div>` : ""}
              <div class="review-footer">
                <span>${esc(rev.sourceLabel || rev.author || "")}</span>
                <span style="display:flex;align-items:center;gap:8px;">
                  <button class="btn ghost btn-xs" data-react-key="${esc(reactKey)}">${liked ? "👍 已赞有用" : "👍 有用"}</button>
                  ${esc(rev.date || "")}
                  ${srcUrl ? ` · <a class="wiki-link" style="margin:0;" href="${esc(srcUrl)}" target="_blank" rel="noopener noreferrer">原帖 ↗</a>` : ""}
                </span>
              </div>
            </div>`;
        })
        .join("");

      gridEl.querySelectorAll(".review-quote").forEach((bq) => bq.addEventListener("click", () => bq.classList.toggle("is-clamped")));
      gridEl.querySelectorAll("[data-del-urev]").forEach((btn) =>
        btn.addEventListener("click", () => {
          window.TravelInteractive?.deleteUserReview(guide.id, btn.dataset.delUrev);
          showToast("已删除该条个人实测点评");
          renderReviewsGrid(guide);
        })
      );
      gridEl.querySelectorAll("[data-react-key]").forEach((btn) =>
        btn.addEventListener("click", () => {
          window.TravelInteractive?.toggleReaction(btn.dataset.reactKey);
          renderReviewsGrid(guide);
        })
      );
    }

    if (toggleWrapEl) {
      if (visibleReviews.length > 4) {
        const extraCount = visibleReviews.length - 4;
        toggleWrapEl.innerHTML = `<button type="button" class="btn-secondary-com btn-sm-com" id="toggleExtraReviewsBtn">展开其余 ${extraCount} 条真实评价 ▾</button>`;
        const tBtn = document.getElementById("toggleExtraReviewsBtn");
        tBtn?.addEventListener("click", () => {
          const expanded = tBtn.dataset.expanded === "1";
          gridEl?.querySelectorAll("[data-extra-review]").forEach((el) => { el.hidden = expanded; });
          tBtn.dataset.expanded = expanded ? "0" : "1";
          tBtn.textContent = expanded ? `展开其余 ${extraCount} 条真实评价 ▾` : "收起其余评价 ▴";
        });
      } else {
        toggleWrapEl.innerHTML = "";
      }
    }
  }

  function renderPlannedPreview(main, dest) {
    main.innerHTML = `
      <div class="subapp-shell">
        <section class="planned-preview">
          <span class="planned-seal">第 ${String(dest.order).padStart(2, "0")} 站 · ${esc(dest.region)} · ${esc(dest.province)} · 待解锁</span>
          <h1>${esc(dest.name)}</h1>
          <p class="tagline">${esc(dest.tagline || "")}</p>
          <div class="planned-blueprint">
            <strong>✨ 本站深度攻略正在采编中</strong>
            <ul>
              <li><strong>人文历史与片区</strong>：梳理当地历史脉络、文化符号与必懂片区格局。</li>
              <li><strong>核心机位与动线</strong>：精选经典与小众打卡点，配套带坐标交互式漫游路线。</li>
              <li><strong>地道寻味与口碑</strong>：整理本地老字号、避坑贴士与多平台真实出行评价。</li>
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

    const lmCategories = ["全部", ...new Set(lms.map((x) => x.category).filter(Boolean))];
    if (!lmCategories.includes(state.landmarkCategory)) state.landmarkCategory = "全部";
    const visibleLms = state.landmarkCategory === "全部" ? lms : lms.filter((x) => x.category === state.landmarkCategory);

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
    const mainAlert = tips[0] || { title: "行前预约提醒", detail: "热门场馆建议提前在官方小程序确认预约时段与闭馆日。" };

    let stageBannerHtml = "";
    if (guide.status !== "completed" && guide.stagePlan?.length) {
      stageBannerHtml = `<div class="stage-notice" style="margin-bottom:16px;"><span>✍️</span><span>本站为连载中攻略（当前 ${guide.currentStage}/${guide.totalStages} 阶段 · 最近更新 ${esc(guide.lastUpdated || "")}），更多打卡点与老店将按计划自动补充。</span></div>`;
    }

    main.innerHTML = `
      <div class="city-page">
        ${state.citySubdomain ? `<div class="city-subdomain-banner" style="margin-bottom:12px;"><span>🌐 正在访问热门城市直达域名 <strong>https://${esc(state.citySubdomain)}</strong></span><a class="wiki-link" style="margin:0;" href="https://yuyouji.app/">浏览全部城市 →</a></div>` : ""}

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
            <button type="button" class="btn-secondary-com btn-sm-com" id="shareCityBtn">↗ 分享</button>
            <button type="button" class="btn-secondary-com btn-sm-com" id="printCityTopBtn">导出 PDF</button>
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

        ${stageBannerHtml}

        <!-- 5-Photo Bento Mosaic -->
        <div class="bento-mosaic" id="cityBento">
          ${bento5.map((p, i) => `
            <div class="bento-cell ${i === 0 ? "main" : ""}" data-bento-idx="${i}">
              <img src="${esc(p.src)}" alt="${esc(p.caption)}" />
              <span class="bento-label">${esc(p.caption)}</span>
            </div>`).join("")}
          <button type="button" class="bento-all-btn" id="openAllPhotosBtn">查看全部 ${galleryItems.length} 张实拍</button>
        </div>

        <!-- 5-Col Unclipped Quick Decision Bar -->
        <div class="decision-strip">
          ${decisionItems.map(([k, v], i) => `
            <div class="decision-cell">
              <div class="decision-k">${k}</div>
              <div class="decision-v"${i === 3 ? ' id="cityQuickWeatherVal"' : ""}>${esc(v)}</div>
            </div>`).join("")}
        </div>

        <!-- Subframe 2-Column Conversion Body -->
        <div class="city-layout">
          <div class="city-main-col">
            <nav class="city-anchor-nav" aria-label="页内章节目录">
              <a class="active" href="#sec-neighborhoods">片区速懂</a>
              <a href="#sec-landmarks">核心打卡 (${lms.length})</a>
              <a href="#sec-foods">地道老店 (${foods.length})</a>
              <a href="#sec-itinerary">${cityDaysCount}日不绕路路线</a>
              <a href="#sec-tips">预约与避坑</a>
              <a href="#sec-reviews">真实口碑 (<span id="tocReviewCount">${revs.length}</span>)</a>
              <a href="#sec-live-gallery">人文与实景</a>
            </nav>

            <!-- 1. 片区速懂 + 可折叠城市印象/百科/历史 -->
            <section class="city-section-block" id="sec-neighborhoods">
              <h2>片区速懂</h2>
              ${nbs.length ? `
                <div class="nb-grid-3">
                  ${nbs.slice(0, 3).map((nb) => `
                    <div class="nb-card-com">
                      <h3>${esc(shortPlaceName(nb.name))}</h3>
                      <div class="nb-vibe-com">${esc(shortLead(nb.vibe, 16))}</div>
                      <p>${esc(cleanMd(nb.highlights || ""))}</p>
                    </div>`).join("")}
                </div>` : ""}

              <details class="editorial-fold" id="overviewWikiFold">
                <summary>
                  <span class="fold-title">📖 城市印象 · 维基百科实时档案与人文脉络</span>
                  <span class="fold-meta">展开阅读 ▾</span>
                </summary>
                <div class="fold-body">
                  <div class="overview-grid" style="margin-bottom:16px;">
                    <div class="editorial-prose"><p style="margin:0;">${esc(guide.overview || "")}</p></div>
                    <div class="wiki-live-card">
                      <div class="wiki-live-head"><span>🌐 维基百科实时档案</span><span>百科档案</span></div>
                      <div class="wiki-live-body" id="wikiLiveBody">正在从中文维基百科加载实时摘要…</div>
                    </div>
                  </div>
                  ${guide.historyAndCulture?.summary ? `<p style="font-size:13.5px;color:var(--ink-soft);margin:0 0 14px;">${esc(guide.historyAndCulture.summary)}</p>` : ""}
                  ${timeline.length ? `
                    <div class="timeline" style="margin-bottom:14px;">
                      ${timeline.map((t) => `
                        <div class="timeline-item">
                          <div class="timeline-period">${esc(t.period)}</div>
                          <h4 class="timeline-title">${esc(t.title)}</h4>
                          <p class="timeline-detail">${esc(t.detail)}</p>
                        </div>`).join("")}
                    </div>` : ""}
                  ${themes.length ? `
                    <div class="themes-grid">
                      ${themes.map((th) => {
                        const img = safeUrl(th.image);
                        return `
                          <div class="theme-card">
                            ${img ? `<img class="theme-card-img lightbox-trigger" loading="lazy" decoding="async" src="${esc(img)}" alt="${esc(th.title)}" data-caption="${esc(th.title)}" />` : ""}
                            <div class="theme-card-body">
                              <h4>${esc(th.title)}</h4>
                              <p>${esc(th.description)}</p>
                              ${th.whereToFeel ? `<div class="where-box"><strong>沉浸体验地：</strong>${esc(th.whereToFeel)}</div>` : ""}
                            </div>
                          </div>`;
                      }).join("")}
                    </div>` : ""}
                </div>
              </details>
            </section>

            <!-- 2. 核心打卡 -->
            <section class="city-section-block" id="sec-landmarks">
              <div class="city-section-head">
                <h2>核心打卡</h2>
                <span style="font-size:12.5px;color:var(--ink-muted);">实测收录 ${lms.length} 处</span>
              </div>
              ${lmCategories.length > 2 ? `
                <div class="filter-row" id="landmarkCategoryRow" style="margin-bottom:12px;">
                  ${lmCategories.map((c) => `<button class="filter-pill ${state.landmarkCategory === c ? "active" : ""}" data-lm-cat="${esc(c)}">${esc(c)}</button>`).join("")}
                </div>` : ""}
              <div class="spot-list" id="landmarksGrid">
                ${visibleLms.map((lm, idx) => {
                  const img = safeUrl(lm.image);
                  const isExtra = idx >= 6;
                  const mk = window.TravelInteractive?.getSpotMarks()[`${guide.id}::${lm.name}`] || "";
                  const lbl = mk === "been" ? "✅ 已打卡" : mk === "want" ? "⭐ 已想去" : "☆ 想去";
                  return `
                    <article class="spot-row-card"${isExtra ? " hidden data-extra-landmark" : ""}>
                      ${img ? `<img class="spot-row-img lightbox-trigger" loading="lazy" decoding="async" src="${esc(img)}" alt="${esc(lm.name)}" data-caption="${esc(lm.name)} · ${esc(lm.district || "")}" />` : ""}
                      <div class="spot-row-body">
                        <div class="spot-row-top">
                          <h3>${esc(shortPlaceName(lm.name))}</h3>
                          <span class="rating-text">${esc(lm.rating ? `${lm.rating} 分` : "实测推荐")}</span>
                        </div>
                        <div class="spot-pill-row">
                          <span class="badge-soft-persimmon">${esc(shortTicketBadge(lm.ticketInfo))}</span>
                          <span class="badge-soft-neutral">建议 ${esc(shortLead(lm.recommendedDuration, 10) || "2 小时")}</span>
                          ${lm.bestTime ? `<span class="badge-soft-jade">${esc(shortLead(lm.bestTime, 12))}</span>` : ""}
                        </div>
                        <div class="spot-camera-bar">
                          <span class="cam-txt">📷 最佳机位：${esc(shortPhotoSpot(lm.photoSpot || lm.description || ""))}</span>
                          <div class="spot-row-actions">
                            <button type="button" class="spot-act-btn ${mk ? "active" : ""}" data-spot-mark="${esc(lm.name)}">${lbl}</button>
                            <button type="button" class="spot-act-btn" data-add-plan-place="${esc(shortPlaceName(lm.name))}" data-add-plan-note="${esc(shortLead(lm.district, 16))}">+ 行程</button>
                          </div>
                        </div>
                        <details class="card-detail-fold">
                          <summary>展开门票规则 · 高德实时 POI 与平台直达</summary>
                          <div class="card-detail-body">
                            ${lm.description ? `<p class="card-full-desc">${esc(cleanMd(lm.description))}</p>` : ""}
                            <div class="meta-kv-list">
                              <div><strong>门票：</strong>${esc(cleanMd(lm.ticketInfo || "详见现场"))}</div>
                              <div><strong>最佳时段：</strong>${esc(cleanMd(lm.bestTime || "全天皆宜"))}</div>
                            </div>
                            ${lm.photoSpot ? `<div class="photo-spot-box"><strong>📷 机位详解：</strong>${esc(cleanMd(lm.photoSpot))}</div>` : ""}
                            <div class="amap-slot-target" id="amap-landmark-${idx}"></div>
                            ${buildPlatformLinksHtml(guide.name, lm.name, guide.region, false)}
                          </div>
                        </details>
                      </div>
                    </article>`;
                }).join("")}
              </div>
              ${visibleLms.length > 6 ? `<div class="grid-expand-row"><button type="button" class="btn-secondary-com btn-sm-com" id="toggleExtraLandmarksBtn">展开其余 ${visibleLms.length - 6} 处打卡点 ▾</button></div>` : ""}
            </section>

            <!-- 3. 地道老店 -->
            <section class="city-section-block" id="sec-foods">
              <div class="city-section-head">
                <h2>地道老店</h2>
                <span style="font-size:12.5px;color:var(--ink-muted);">口碑收录 ${foods.length} 家</span>
              </div>
              <div class="spot-list" id="foodsGrid">
                ${foods.map((food, idx) => {
                  const img = safeUrl(food.image);
                  const isExtra = idx >= 6;
                  const mk = window.TravelInteractive?.getFoodMarks()[`${guide.id}::${food.name}`] || "";
                  const lbl = mk === "eaten" ? "✅ 已吃" : mk === "want" ? "⭐ 想吃" : "☆ 想吃";
                  return `
                    <article class="spot-row-card"${isExtra ? " hidden data-extra-food" : ""}>
                      ${img ? `<img class="spot-row-img lightbox-trigger" loading="lazy" decoding="async" src="${esc(img)}" alt="${esc(food.name)}" data-caption="${esc(food.name)} · ${esc(food.type || "")}" />` : ""}
                      <div class="spot-row-body">
                        <div class="spot-row-top">
                          <h3>${esc(shortPlaceName(food.name))}</h3>
                          <span class="badge-soft-persimmon">${esc(shortPrice(food.avgPrice))}</span>
                        </div>
                        <div class="spot-pill-row">
                          <span class="badge-soft-neutral">${esc(shortLead(food.type || "地道风味", 12))}</span>
                          ${(food.mustOrder || []).slice(0, 2).map((d) => `<span class="badge-soft-jade">必点 · ${esc(d)}</span>`).join("")}
                        </div>
                        <div class="spot-camera-bar">
                          <span class="cam-txt">${esc(cleanMd(food.localVerdict || food.description || ""))}</span>
                          <div class="spot-row-actions">
                            <button type="button" class="spot-act-btn ${mk ? "active" : ""}" data-food-mark="${esc(food.name)}">${lbl}</button>
                            <button type="button" class="spot-act-btn" data-add-plan-place="${esc(shortPlaceName(food.name))}" data-add-plan-note="${esc(shortPrice(food.avgPrice))}">+ 行程</button>
                          </div>
                        </div>
                        <details class="card-detail-fold">
                          <summary>展开本地口碑 · 点单贴士与高德直达</summary>
                          <div class="card-detail-body">
                            ${food.description ? `<p class="card-full-desc">${esc(cleanMd(food.description))}</p>` : ""}
                            ${food.localVerdict ? `<div class="verdict-box"><strong>真实口碑：</strong>${esc(cleanMd(food.localVerdict))}</div>` : ""}
                            ${food.tip ? `<div class="tip-inline">💡 ${esc(cleanMd(food.tip))}</div>` : ""}
                            <div class="amap-slot-target" id="amap-food-${idx}"></div>
                            ${buildPlatformLinksHtml(guide.name, food.name, guide.region, true)}
                          </div>
                        </details>
                      </div>
                    </article>`;
                }).join("")}
              </div>
              ${foods.length > 6 ? `<div class="grid-expand-row"><button type="button" class="btn-secondary-com btn-sm-com" id="toggleExtraFoodsBtn">展开其余 ${foods.length - 6} 家老店 ▾</button></div>` : ""}
            </section>

            <!-- 4. 3 日不绕路路线 + 交互式动线地图 -->
            <section class="city-section-block" id="sec-itinerary">
              <div class="city-section-head">
                <h2>${cityDaysCount} 日不绕路路线</h2>
                <span style="font-size:12.5px;color:var(--ink-muted);">按地铁与步行顺路排好</span>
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
                    <button type="button" class="spot-act-btn" style="margin-top:12px;width:100%;" data-apply-route="${esc(guide.id)}" data-route-idx="${i}">套用本日动线</button>
                  </div>`).join("")}
              </div>
              <details class="editorial-fold" id="routeMapFold">
                <summary>
                  <span class="fold-title">🗺️ 展开交互式路线动线地图（站点坐标、距离测算与巡航）</span>
                  <span class="fold-meta">点击加载地图 ▾</span>
                </summary>
                <div class="fold-body">
                  <div id="routeExplorerMount"></div>
                </div>
              </details>
            </section>

            <!-- 5. 高优先级预约与避坑提醒 -->
            <section class="city-section-block" id="sec-tips">
              <div class="city-section-head">
                <h2>预约与避坑提醒</h2>
                ${tips.length > 1 ? `<button type="button" class="btn-secondary-com btn-sm-com" id="toggleAllTipsBtn">全部展开</button>` : ""}
              </div>
              <div class="alert-card-com">
                <strong>⚠️ 高优先级预约与避坑提醒 · ${esc(mainAlert.title)}</strong>
                <p>${esc(cleanMd(mainAlert.detail))}</p>
              </div>
              <div class="tips-accordion-grid" id="tipsAccordionGrid">
                ${tips.slice(1).map((tip) => `
                  <details class="tip-fold">
                    <summary>
                      <span class="tip-category">${esc(tip.category || "贴士")}</span>
                      <span class="tip-fold-title">${esc(tip.title)}</span>
                    </summary>
                    <div class="tip-fold-body">${esc(cleanMd(tip.detail))}</div>
                  </details>`).join("")}
              </div>
            </section>

            <!-- 6. 真实口碑 & 写点评 & 私人笔记 -->
            <section class="city-section-block" id="sec-reviews">
              <div class="city-section-head">
                <h2>真实口碑</h2>
                <button type="button" class="btn-secondary-com btn-sm-com" id="toggleComposerBtn">✍️ 写我的实测点评</button>
              </div>
              <div class="live-reviews-bar" id="liveReviewsBar">
                <span id="liveReviewsStatus">汇集多平台真实出行口碑与本地食客反馈 · 欢迎写下你的实地体验。</span>
              </div>
              <form class="user-review-composer" id="userReviewComposer" hidden>
                <div class="composer-grid">
                  <input type="text" id="urevTarget" class="api-input" style="margin:0;" list="urevTargetList" placeholder="选择或输入你评价的景点 / 餐厅名称" required />
                  <datalist id="urevTargetList">
                    ${lms.map((x) => `<option value="${esc(x.name)}"></option>`).join("")}
                    ${foods.map((x) => `<option value="${esc(x.name)}"></option>`).join("")}
                  </datalist>
                  <select id="urevRating" class="api-input" style="margin:0;">
                    <option value="5">★★★★★ 5.0 强烈推荐</option>
                    <option value="4.5">★★★★☆ 4.5 很不错</option>
                    <option value="4">★★★★ 4.0 值得一去</option>
                    <option value="3">★★★ 3.0 中规中矩</option>
                    <option value="2">★★ 2.0 建议避坑</option>
                  </select>
                </div>
                <textarea id="urevQuote" class="notes-textarea" style="min-height:70px;margin-bottom:10px;" placeholder="写下你的真实体验、排队情况、推荐菜品或避坑建议…" required></textarea>
                <div class="composer-grid">
                  <input type="text" id="urevPros" class="api-input" style="margin:0;" placeholder="一句话亮点（可选）" />
                  <input type="text" id="urevCons" class="api-input" style="margin:0;" placeholder="一句话槽点或避坑（可选）" />
                </div>
                <div style="display:flex;justify-content:flex-end;gap:8px;">
                  <button type="button" class="btn ghost btn-sm" id="cancelComposerBtn">取消</button>
                  <button type="submit" class="btn primary btn-sm">发布到口碑区</button>
                </div>
              </form>
              <div class="filter-row" id="reviewPlatformRow"></div>
              <div class="reviews-grid" id="reviewsGridContainer"></div>
              <div class="grid-expand-row" id="reviewsToggleRow"></div>

              <details class="editorial-fold notes-fold"${savedNote ? " open" : ""} style="margin-top:16px;">
                <summary>
                  <span class="fold-title">📝 我的「${esc(guide.name)}」私人出行笔记${savedNote ? "（已记录）" : ""}</span>
                  <span class="fold-meta">${savedNote ? "收起 ▴" : "展开 ▾"}</span>
                </summary>
                <div class="fold-body">
                  <textarea class="notes-textarea" id="cityNoteInput" placeholder="记录你想去的店铺、酒店备忘或预订提醒（自动保存在本机）…">${esc(savedNote)}</textarea>
                  <div class="notes-actions">
                    <span style="font-size:12px;color:var(--ink-muted);">本地存储，不依赖网络</span>
                    <button class="btn-pine btn-sm-com" id="saveCityNoteBtn">保存笔记</button>
                  </div>
                </div>
              </details>
            </section>

            <!-- 7. 更多实景图集 -->
            <section class="city-section-block" id="sec-live-gallery">
              <details class="editorial-fold" id="liveGalleryFold">
                <summary>
                  <span class="fold-title">📸 更多「${esc(guide.name)}」在线实景摄影图集（按需加载）</span>
                  <span class="fold-meta">展开加载 ▾</span>
                </summary>
                <div class="fold-body">
                  <div class="live-toolbar">
                    <div class="live-status-text" id="liveGalleryStatus">展开后自动同步「${esc(guide.name)}」更多城市实景照片…</div>
                    <button type="button" class="btn ghost btn-sm" id="refreshLiveBtn">🔄 换一批实景</button>
                  </div>
                  <div class="live-gallery-grid" id="liveGalleryGrid"></div>
                </div>
              </details>
            </section>
          </div>

          <!-- Subframe Right Sticky Conversion Rail -->
          <aside class="city-aside">
            <div class="aside-card">
              <h3>把${esc(guide.name)}排进你的假期</h3>
              <p>按你的出发日期与同行人数，自动对齐动线与预算。</p>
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
              <div class="aside-estimate-bar">
                <span id="asideEstimateLabel">${cityDaysCount} 天 · ${esc(currentOpt.label)} 预估</span>
                <strong id="asideEstimateVal">约 ¥${calcCost().toLocaleString("zh-CN")}</strong>
              </div>
              <div class="aside-cta-stack">
                <button type="button" class="btn-persimmon btn-block" id="generateCityTripBtn">一键生成我的${esc(guide.name)} ${cityDaysCount} 日行程</button>
                <button type="button" class="btn-secondary-com btn-block" id="exportCityPdfBtn">导出离线 PDF 攻略</button>
              </div>
              <div class="aside-embedded-booking">
                <h4>行前必约提醒</h4>
                <div class="booking-list">
                  ${bookingTips.map((t) => `
                    <div class="booking-row">
                      <strong>${esc(cleanMd(t.category || "必看提醒"))}</strong>
                      <span>${esc(cleanMd(t.title))}</span>
                    </div>`).join("")}
                </div>
              </div>
            </div>

            <!-- Live Weather & FX Card -->
            <div class="aside-card aside-telemetry-card">
              <div class="telemetry-head">
                <span>🌤️ ${esc(guide.name)}实时天气</span>
                <span>实时气象</span>
              </div>
              <div id="weatherCardBody" style="font-size:12.5px;color:var(--ink-muted);">正在同步实时天气…</div>
              ${needsFx ? `
                <div style="margin-top:14px;padding-top:12px;border-top:1px dashed var(--border);">
                  <div class="telemetry-head">
                    <span>💱 实时汇率 (${esc(geo.currencyCode)} ⇄ CNY)</span>
                    <span id="fxProviderLabel">实时牌价</span>
                  </div>
                  <div id="fxCardBody" style="font-size:12.5px;color:var(--ink-muted);">正在同步今日实时汇率…</div>
                </div>` : ""}
            </div>

            <!-- Walks Sub-site Card (Codex's walks.yuyouji.app kept intact) -->
            <div class="aside-card aside-walk-card">
              <div class="aside-walk-media">
                <img loading="lazy" src="${esc(safeUrl(lms[1]?.image || guide.hero?.image))}" alt="山海日行步行线" />
              </div>
              <div class="aside-walk-body">
                <div style="font-size:11.5px;color:var(--ink-muted);margin-bottom:4px;">精选 Citywalk 推荐</div>
                <h3 style="font-size:16px;">山海日行 · 老街步行线</h3>
                <p style="margin-bottom:12px;font-size:12.5px;color:var(--ink-soft);">串联历史街巷与沿途咖啡茶馆，适合放慢脚步的半日漫游。</p>
                <a class="btn-pine btn-block btn-sm-com" href="${WALKS_URL}" target="_blank" rel="noopener noreferrer">查看步行地图 ↗</a>
              </div>
            </div>
          </aside>
        </div>
      </div>
    `;

    renderReviewsGrid(guide);

    // Bento & All-Photo Lightbox
    main.querySelectorAll("[data-bento-idx]").forEach((el) =>
      el.addEventListener("click", () => {
        state.lightboxItems = galleryItems;
        openLightbox(Number(el.dataset.bentoIdx));
      })
    );
    main.querySelector("#openAllPhotosBtn")?.addEventListener("click", () => {
      state.lightboxItems = galleryItems;
      openLightbox(0);
    });

    // Top Actions & Aside Form
    main.querySelector("#toggleBookmarkBtn")?.addEventListener("click", (e) => {
      const saved = toggleBookmark(guide.id);
      e.currentTarget.textContent = saved ? "♥ 已收藏" : "♡ 收藏";
    });
    main.querySelector("#shareCityBtn")?.addEventListener("click", () => {
      navigator.clipboard?.writeText(location.href).catch(() => {});
      showToast(`已复制「${guide.name}」攻略链接`);
    });
    main.querySelector("#printCityTopBtn")?.addEventListener("click", () => window.print());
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
      });
    });

    // Anchor Nav smooth highlight
    main.querySelectorAll(".city-anchor-nav a").forEach((a) =>
      a.addEventListener("click", () => {
        main.querySelectorAll(".city-anchor-nav a").forEach((x) => x.classList.remove("active"));
        a.classList.add("active");
      })
    );

    // Expand extra landmarks / foods / tips
    main.querySelector("#landmarkCategoryRow")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-lm-cat]");
      if (!btn) return;
      state.landmarkCategory = btn.dataset.lmCat;
      renderGuideView(main, guide.id);
    });
    main.querySelector("#toggleExtraLandmarksBtn")?.addEventListener("click", (e) => {
      const btn = e.currentTarget;
      const expanded = btn.dataset.expanded === "1";
      main.querySelectorAll("[data-extra-landmark]").forEach((el) => { el.hidden = expanded; });
      btn.dataset.expanded = expanded ? "0" : "1";
      btn.textContent = expanded ? `展开其余 ${visibleLms.length - 6} 处打卡点 ▾` : "收起其余打卡点 ▴";
    });
    main.querySelector("#toggleExtraFoodsBtn")?.addEventListener("click", (e) => {
      const btn = e.currentTarget;
      const expanded = btn.dataset.expanded === "1";
      main.querySelectorAll("[data-extra-food]").forEach((el) => { el.hidden = expanded; });
      btn.dataset.expanded = expanded ? "0" : "1";
      btn.textContent = expanded ? `展开其余 ${foods.length - 6} 家老店 ▾` : "收起其余老店 ▴";
    });
    main.querySelector("#toggleAllTipsBtn")?.addEventListener("click", (e) => {
      const btn = e.currentTarget;
      const folds = main.querySelectorAll("#tipsAccordionGrid .tip-fold");
      const allOpen = Array.from(folds).every((d) => d.open);
      folds.forEach((d) => { d.open = !allOpen; });
      btn.textContent = allOpen ? "全部展开" : "全部收起";
    });

    // Spot/Food interactive checkmarks & quick-add to yuyouji_trip_plans_v1
    main.querySelectorAll("[data-spot-mark]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const next = window.TravelInteractive?.toggleSpotMark(guide.id, btn.dataset.spotMark);
        btn.textContent = next === "been" ? "✅ 已打卡" : next === "want" ? "⭐ 已想去" : "☆ 想去";
        btn.classList.toggle("active", !!next);
        showToast(next === "been" ? "✅ 已打卡该景点！" : next === "want" ? "⭐ 已加入想去清单" : "已取消标记");
      })
    );
    main.querySelectorAll("[data-food-mark]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const next = window.TravelInteractive?.toggleFoodMark(guide.id, btn.dataset.foodMark);
        btn.textContent = next === "eaten" ? "✅ 已吃" : next === "want" ? "⭐ 想吃" : "☆ 想吃";
        btn.classList.toggle("active", !!next);
        showToast(next === "eaten" ? "✅ 已打卡吃过（已同步寻味站）" : next === "want" ? "⭐ 已加入想吃清单" : "已取消标记");
      })
    );
    main.querySelectorAll("[data-add-plan-place]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const added = window.TravelInteractive?.quickAddToCityPlan(guide.id, btn.dataset.addPlanPlace, btn.dataset.addPlanNote, guides);
        syncHeaderCounts();
        state.drawerCityId = guide.id;
        showToast(added ? `📅 已加入「${guide.name}」Day 1 行程单！` : `「${btn.dataset.addPlanPlace}」已在 Day 1 行程中`);
      })
    );

    // Lazy-mount Interactive Route Map when fold opens
    const routeFold = main.querySelector("#routeMapFold");
    routeFold?.addEventListener("toggle", () => {
      const mount = main.querySelector("#routeExplorerMount");
      if (routeFold.open && mount && !mount.dataset.loaded && window.CityRouteMap) {
        mount.dataset.loaded = "1";
        cleanupGuideWidgets();
        activeRouteMapCtrl = window.CityRouteMap.mountRouteExplorer(mount, { guide, guides, cityGeo: geo, showToast });
      }
    });

    // Review Composer & Notes & Gallery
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
      window.TravelInteractive?.addUserReview(guide.id, {
        target,
        rating: document.getElementById("urevRating").value,
        quote,
        pros: document.getElementById("urevPros").value.trim(),
        cons: document.getElementById("urevCons").value.trim(),
      });
      composer.reset();
      composer.hidden = true;
      state.reviewPlatform = "全部";
      renderReviewsGrid(guide);
      showToast("✍️ 你的实测点评已发布到口碑区！");
    });
    main.querySelector("#saveCityNoteBtn")?.addEventListener("click", () => saveCityNote(guide.id, document.getElementById("cityNoteInput").value));
    main.querySelector("#refreshLiveBtn")?.addEventListener("click", () => hydrateLiveGallery(guide));

    bindCommonActions(main);
    bindLightboxTriggers();
    hydrateLiveApis(guide, false);
  }

  // --- Live API Hydration (Weather + Quick Decision Strip + FX + Wiki + Reviews + Amap + Gallery) ---
  function shortDayLabel(dateStr, idx) {
    if (idx === 0) return "今天";
    if (idx === 1) return "明天";
    const d = new Date(`${dateStr}T00:00:00`);
    const names = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
    return isNaN(d.getTime()) ? dateStr.slice(5) : `${dateStr.slice(5)} ${names[d.getDay()]}`;
  }

  function renderAmapSlot(slotEl, poi, title) {
    if (!slotEl || !poi) return;
    const photos = (poi.photos || []).slice(0, 3);
    slotEl.innerHTML = `
      <div class="amap-live-strip">
        <div><strong>高德实时 POI：</strong>${poi.rating ? `★ ${esc(poi.rating)} · ` : ""}${poi.cost ? `人均 ¥${esc(poi.cost)} · ` : ""}${esc(poi.address || poi.name)}</div>
        ${poi.openTime ? `<div style="margin-top:2px;opacity:.85;">营业：${esc(poi.openTime)}</div>` : ""}
        ${photos.length ? `<div class="amap-photo-row">${photos.map((u) => `<img class="lightbox-trigger" loading="lazy" src="${esc(safeUrl(u))}" alt="${esc(title)}高德实拍" data-caption="${esc(title)} · 高德商户实拍" onerror="this.remove()" />`).join("")}</div>` : ""}
      </div>`;
    bindLightboxTriggers();
  }

  async function hydrateLiveApis(guide, forceRefresh) {
    const cfg = window.TravelApiConnectors?.getConfig?.() || {};
    if (forceRefresh) window.TravelApiConnectors.saveConfig(cfg);
    const pInfo = await (window.TravelApiConnectors?.detectProxy?.() || Promise.resolve({ available: false }));
    const dest = manifest.destinations.find((d) => d.id === guide.id) || {};
    const geo = guide.geo || dest.geo || {};

    // 1. Live Weather
    const weatherBody = document.getElementById("weatherCardBody");
    if (weatherBody && cfg.enableWeather !== false && geo.lat != null && geo.lng != null) {
      const w = await window.TravelApiConnectors.fetchWeather(geo.lat, geo.lng);
      if (w && document.getElementById("weatherCardBody")) {
        const badgeVal = `${w.current.icon || ""} ${w.current.temp}°C ${w.current.label || ""}`.trim();
        state.weatherCache[guide.id] = badgeVal;
        const quickEl = document.getElementById("cityQuickWeatherVal");
        if (quickEl) quickEl.textContent = badgeVal;
        document.getElementById("weatherCardBody").innerHTML = `
          <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px;">
            <span style="font-size:28px;">${esc(w.current.icon)}</span>
            <div>
              <div class="weather-temp-lg" style="line-height:1.1;">${esc(w.current.temp)}<small style="font-size:15px;font-weight:600;">°C</small></div>
              <div style="font-size:12px;color:var(--ink-muted);">${esc(w.current.label)} · 体感 ${esc(w.current.feelsLike)}°C${w.airQuality ? ` · AQI ${esc(w.airQuality.aqi)}` : ""}</div>
            </div>
          </div>
          <div class="weather-advice" style="font-size:12px;padding:8px 10px;margin-bottom:8px;">${esc(w.advice)}</div>
          <div class="forecast-strip">
            ${(w.daily || []).slice(0, 5).map((d, idx) => `
              <div class="forecast-day">
                <div>${esc(shortDayLabel(d.date, idx))}</div>
                <div class="f-icon">${esc(d.icon)}</div>
                <div class="f-temp">${esc(d.tMin)}°~${esc(d.tMax)}°</div>
              </div>`).join("")}
          </div>`;
      } else if (document.getElementById("weatherCardBody")) {
        document.getElementById("weatherCardBody").textContent = "离线或受限网络，暂未获取实时天气；攻略正文可完整阅读。";
      }
    }

    // 2. Live FX (HK/Macau)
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

    // 3. Lazy Wiki Summary when Overview fold opens
    const wikiFold = document.getElementById("overviewWikiFold");
    const loadWiki = async () => {
      const wikiBody = document.getElementById("wikiLiveBody");
      if (!wikiBody || wikiBody.dataset.loaded || cfg.enableWiki === false) return;
      wikiBody.dataset.loaded = "1";
      const wiki = await window.TravelApiConnectors.fetchWikiSummary(guide.wikiQueries?.cityTitle || guide.name);
      if (wiki && document.getElementById("wikiLiveBody")) {
        const fb = safeUrl(guide.landmarks?.items?.[0]?.image || guide.hero?.image);
        const thumbSrc = safeUrl(wiki.thumbnail) || fb;
        document.getElementById("wikiLiveBody").innerHTML = `
          ${thumbSrc ? `<img class="wiki-live-thumb lightbox-trigger" loading="lazy" referrerpolicy="no-referrer" src="${esc(thumbSrc)}" data-fb="${esc(fb)}" alt="${esc(wiki.title)}" onerror="if(this.dataset.fb && this.src.indexOf(this.dataset.fb)===-1){this.src=this.dataset.fb;this.dataset.fb='';}else{this.remove();}" />` : ""}
          <div>${esc(wiki.extract.slice(0, 110))}${wiki.extract.length > 110 ? "…" : ""}</div>
          <a class="wiki-link" href="${esc(safeUrl(wiki.pageUrl))}" target="_blank" rel="noopener noreferrer">阅读完整维基百科词条 →</a>`;
        bindLightboxTriggers();
      } else if (document.getElementById("wikiLiveBody")) {
        document.getElementById("wikiLiveBody").textContent = "暂未连接到维基百科；本页人文脉络可离线完整阅读。";
      }
    };
    wikiFold?.addEventListener("toggle", () => { if (wikiFold.open) loadWiki(); });

    // 4. Optional Live Reviews (Google Places / TripAdvisor)
    const liveRevStatus = document.getElementById("liveReviewsStatus");
    if (liveRevStatus && pInfo.available) {
      const hasG = window.TravelApiConnectors.hasProviderKey("googlePlacesKey");
      const hasT = window.TravelApiConnectors.hasProviderKey("tripadvisorKey");
      if (hasG || hasT) {
        const [gRes, tRes] = await Promise.all([
          window.TravelApiConnectors.fetchGooglePlacesLive(guide),
          window.TravelApiConnectors.fetchTripAdvisorLive(guide),
        ]);
        const merged = [...(gRes.reviews || []), ...(tRes.reviews || [])];
        state.extraLivePhotosByCity[guide.id] = [...(gRes.photos || []), ...(tRes.photos || [])];
        state.liveReviewsByCity[guide.id] = merged;
        if (merged.length) renderReviewsGrid(guide);
      }
    }

    // 5. Lazy Photo Gallery
    const galleryFold = document.getElementById("liveGalleryFold");
    galleryFold?.addEventListener("toggle", () => {
      if (galleryFold.open && !galleryFold.dataset.loaded) hydrateLiveGallery(guide);
    });

    // 6. Optional Amap Live POI
    if (window.TravelApiConnectors?.hasProviderKey?.("amapKey")) {
      (guide.landmarks?.items || []).forEach(async (spot, idx) => {
        if (!spot.amapKeyword) return;
        const poi = await window.TravelApiConnectors.fetchAmapPoi(spot.amapKeyword, spot.amapCity || guide.name);
        renderAmapSlot(document.getElementById(`amap-landmark-${idx}`), poi, spot.name);
      });
      (guide.foods?.items || []).forEach(async (food, idx) => {
        if (!food.amapKeyword) return;
        const poi = await window.TravelApiConnectors.fetchAmapPoi(food.amapKeyword, food.amapCity || guide.name);
        renderAmapSlot(document.getElementById(`amap-food-${idx}`), poi, food.name);
      });
    }
  }

  async function hydrateLiveGallery(guide) {
    const grid = document.getElementById("liveGalleryGrid");
    const statusEl = document.getElementById("liveGalleryStatus");
    const galleryFold = document.getElementById("liveGalleryFold");
    if (!grid || !statusEl) return;
    if (galleryFold) galleryFold.dataset.loaded = "1";
    statusEl.textContent = `正在同步「${guide.name}」更多城市实景照片…`;
    const { photos } = await window.TravelApiConnectors.fetchDestinationGallery(guide);
    const allPhotos = [...(state.extraLivePhotosByCity[guide.id] || []), ...photos];
    if (!document.getElementById("liveGalleryGrid")) return;
    if (allPhotos.length) {
      statusEl.textContent = `已实时同步 ${allPhotos.length} 张实景照片`;
      grid.innerHTML = allPhotos
        .map((p) => `<div class="gallery-tile"><img class="lightbox-trigger" loading="lazy" referrerpolicy="no-referrer" src="${esc(safeUrl(p.url))}" alt="${esc(p.label)}" data-full="${esc(safeUrl(p.fullUrl) || safeUrl(p.url))}" data-caption="${esc(p.label)} · ${esc(p.credit)}" onerror="this.closest('.gallery-tile')?.remove()" /><div class="gallery-tile-meta"><div class="gallery-tile-title">${esc(p.label)}</div><div class="gallery-tile-source"><span>${esc(p.provider)}</span></div></div></div>`)
        .join("");
      bindLightboxTriggers();
    } else {
      statusEl.textContent = "暂未获取到更多在线实景图，你可点击顶部 5 图画廊查看本站高清档案。";
    }
  }

  // --- Legacy Subapp Wrappers (Overview / Bookmarks) ---
  function renderOverviewView(main) {
    const s = manifest.stats;
    const changelog = manifest.changelog || [];
    const byRegion = {};
    (manifest.regions || []).forEach((r) => (byRegion[r] = []));
    manifest.destinations.forEach((d) => {
      if (!byRegion[d.region]) byRegion[d.region] = [];
      byRegion[d.region].push(d);
    });
    main.innerHTML = `
      <div class="subapp-shell">
        <section class="overview-hero">
          <h1>${esc(manifest.title || "山海行纪")}</h1>
          <p>${esc(manifest.strategy?.description || manifest.subtitle || "")}</p>
          <div class="stat-cards-row">
            <div class="stat-kpi"><div class="stat-kpi-num">${s.unlockedCount} / ${s.totalPlanned}</div><div class="stat-kpi-label">已解锁目的地（已完成 ${s.completedCount} · 连载中 ${s.inProgressCount}）</div></div>
            <div class="stat-kpi"><div class="stat-kpi-num">${s.totalLandmarks}</div><div class="stat-kpi-label">累计精选打卡点与机位</div></div>
            <div class="stat-kpi"><div class="stat-kpi-num">${s.totalFoods}</div><div class="stat-kpi-label">累计收录地道美食老店</div></div>
            <div class="stat-kpi"><div class="stat-kpi-num">${s.totalReviews}</div><div class="stat-kpi-label">累计整理多平台真实口碑</div></div>
          </div>
        </section>
        <div id="discoverStudioMount"></div>
        <section class="guide-section">
          <div class="section-header"><div><div class="section-kicker">CHINA &amp; HK-MACAU ATLAS</div><h2>八大区域路线图</h2></div></div>
          <div class="region-matrix">
            ${Object.entries(byRegion).map(([region, items]) => `
              <div class="region-box">
                <div class="region-box-head"><h3>${esc(region)}</h3><span style="font-size:12px;color:var(--ink-muted);">已收录 ${items.filter((d) => d.status !== "planned").length} / ${items.length}</span></div>
                <div class="region-city-pills">
                  ${items.map((d) => `<button class="city-pill-btn ${d.status === "completed" ? "completed" : d.status === "in-progress" ? "unlocked" : ""}" data-open-city="${esc(d.id)}"><span>${esc(d.name)}</span></button>`).join("")}
                </div>
              </div>`).join("")}
          </div>
        </section>
        <section class="guide-section">
          <div class="section-header"><div><div class="section-kicker">RECENT UPDATES</div><h2>近期内容更新日志</h2></div></div>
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
      main.innerHTML = `<div class="subapp-shell"><div class="empty-state-com">还没有收藏城市或写下笔记。<br/><br/><button type="button" class="btn-pine" data-nav="home">去探索目的地</button></div></div>`;
      bindCommonActions(main);
      return;
    }
    main.innerHTML = `
      <div class="subapp-shell">
        <div class="section-head-com"><div><h2>我的心愿单与旅行笔记</h2><p>保存在本机浏览器，共 ${savedIds.length} 座城市</p></div></div>
        <div class="dest-grid-4">
          ${savedIds.map((id) => {
            const dest = manifest.destinations.find((d) => d.id === id);
            return dest ? renderDestCard(dest) : "";
          }).join("")}
        </div>
      </div>`;
    bindCommonActions(main);
  }

  // --- Shared Event Binding ---
  function bindCommonActions(scope) {
    scope.querySelectorAll("[data-open-city]").forEach((el) =>
      el.addEventListener("click", (e) => {
        if (e.target.closest("[data-wish]") || e.target.closest("[data-apply-route]")) return;
        const cid = el.dataset.openCity;
        const scrollSec = el.dataset.scrollSec;
        selectDestination(cid);
        if (scrollSec) setTimeout(() => document.getElementById(scrollSec)?.scrollIntoView({ behavior: "smooth" }), 120);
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
    scope.querySelectorAll("[data-nav]").forEach((btn) =>
      btn.addEventListener("click", () => navigateToSubsite(btn.dataset.nav))
    );
    scope.querySelectorAll("[data-open-install]").forEach((btn) =>
      btn.addEventListener("click", openInstallModal)
    );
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
    const cityIds = Object.keys(plans).filter((id) => guides[id] && Object.keys(plans[id]?.days || {}).length);
    const bar = document.getElementById("drawerCityBar");
    const body = document.getElementById("drawerBody");
    if (!cityIds.length) {
      bar.innerHTML = "";
      body.innerHTML = `<div class="empty-state-com">行程单还是空的。<br/><br/><button type="button" class="btn-pine btn-sm-com" id="quickGenSuzhouBtn">一键套用「苏州 3 日经典线」</button></div>`;
      body.querySelector("#quickGenSuzhouBtn")?.addEventListener("click", () => applyCityRouteToPlan(guides.suzhou ? "suzhou" : pickInitialDestination()));
      return;
    }
    if (!cityIds.includes(state.drawerCityId)) state.drawerCityId = cityIds[0];
    bar.innerHTML = cityIds.map((id) => `<button type="button" class="wb-pill ${id === state.drawerCityId ? "active" : ""}" data-drawer-city="${esc(id)}">${esc(guides[id]?.name || id)}</button>`).join("");
    bar.querySelectorAll("[data-drawer-city]").forEach((b) =>
      b.addEventListener("click", () => { state.drawerCityId = b.dataset.drawerCity; renderTripDrawer(); })
    );

    const cur = plans[state.drawerCityId];
    const dayKeys = Object.keys(cur.days || {}).sort((a, b) => Number(a) - Number(b));
    const metaBanner = cur.startDate || cur.travelersLabel || cur.estimatedCost ? `
      <div class="drawer-meta-banner">
        <span>${cur.startDate ? `出发：<strong>${esc(cur.startDate)}</strong>` : ""}${cur.travelersLabel ? ` · <strong>${esc(cur.travelersLabel)}</strong>` : ""}</span>
        ${cur.estimatedCost ? `<span>预估 <strong>约 ¥${Number(cur.estimatedCost).toLocaleString("zh-CN")}</strong></span>` : ""}
      </div>` : "";
    body.innerHTML = metaBanner + dayKeys.map((dk) => `
      <div class="drawer-day-block">
        <h4>Day ${esc(dk)}（${(cur.days[dk] || []).length} 站）</h4>
        ${(cur.days[dk] || []).map((st, idx) => `
          <div class="drawer-stop-item">
            <div class="drawer-stop-info">
              <strong>${st.time ? esc(st.time) + " · " : ""}${esc(shortPlaceName(st.place))}</strong>
              <span>${esc(st.note || "")}</span>
            </div>
            <button type="button" class="drawer-rm-btn" data-rm-day="${esc(dk)}" data-rm-idx="${idx}" aria-label="移除">✕</button>
          </div>`).join("")}
      </div>`).join("");
    body.querySelectorAll("[data-rm-idx]").forEach((b) =>
      b.addEventListener("click", () => {
        cur.days[b.dataset.rmDay].splice(Number(b.dataset.rmIdx), 1);
        if (!cur.days[b.dataset.rmDay].length) delete cur.days[b.dataset.rmDay];
        if (!Object.keys(cur.days).length) delete plans[state.drawerCityId];
        saveTripPlans(plans);
        renderTripDrawer();
      })
    );
  }

  function renderWishlistModal() {
    const body = document.getElementById("wishlistModalBody");
    const ids = getBookmarks();
    if (!ids.length) {
      body.innerHTML = '<div class="empty-state-com">还没有收藏目的地，点击城市卡片右上角爱心即可加入心愿单。</div>';
      return;
    }
    body.innerHTML = `<div class="spot-list">${ids.map((id) => {
      const g = guides[id];
      const d = manifest.destinations.find((x) => x.id === id);
      if (!d) return "";
      const img = safeUrl(g?.hero?.image || d.heroImage);
      return `
        <div class="spot-row-card" style="grid-template-columns:84px 1fr;padding:10px;gap:12px;">
          ${img ? `<img class="spot-row-img" style="width:84px;height:64px;" src="${esc(img)}" alt="${esc(d.name)}" />` : ""}
          <div class="spot-row-top" style="margin:0;align-items:center;">
            <div><strong>${esc(d.name)}</strong><div style="font-size:12px;color:var(--ink-muted);">${esc(d.tagline || "")}</div></div>
            <div style="display:flex;gap:6px;">
              <button type="button" class="btn-pine btn-sm-com" data-wish-go="${esc(id)}">打开</button>
              <button type="button" class="btn-secondary-com btn-sm-com" data-wish-rm="${esc(id)}">移除</button>
            </div>
          </div>
        </div>`;
    }).join("")}</div>`;
    body.querySelectorAll("[data-wish-go]").forEach((b) =>
      b.addEventListener("click", () => { document.getElementById("wishlistModal").hidden = true; selectDestination(b.dataset.wishGo); })
    );
    body.querySelectorAll("[data-wish-rm]").forEach((b) =>
      b.addEventListener("click", () => { toggleBookmark(b.dataset.wishRm, true); renderWishlistModal(); })
    );
  }

  // --- Lightbox ---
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

  function closeLightbox() {
    document.getElementById("lightbox").hidden = true;
  }

  // --- Modals & PWA ---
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
    el.textContent = "正在测试连通性…";
    const res = await window.TravelApiConnectors.pingProvider(provider, readDraftApiConfig());
    el.className = `ping-result ${res.ok ? "ok" : "fail"}`;
    el.textContent = `${res.ok ? "✅" : "⚠️"} ${res.message}${res.latencyMs ? ` · ${res.latencyMs}ms` : ""}`;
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
    document.querySelectorAll(".ping-result").forEach((el) => { el.className = "ping-result"; el.textContent = ""; });
    document.getElementById("apiModal").hidden = false;

    const pInfo = await window.TravelApiConnectors.detectProxy(true);
    const banner = document.getElementById("proxyModeBanner");
    const syncBtn = document.getElementById("syncServerKeysBtn");
    if (pInfo.available) {
      const serverKeys = Object.entries(pInfo.configuredOnServer || {}).filter(([, v]) => v).map(([k]) => k.replace("Key", ""));
      const isCloud = pInfo.mode === "cloud-serverless";
      banner.className = "proxy-banner connected";
      banner.innerHTML = isCloud
        ? `🟢 <strong>已连接 Cloudflare 边缘代理</strong>${serverKeys.length ? ` · 已生效：<code>${esc(serverKeys.join(", "))}</code>` : ""}`
        : `🟢 <strong>本地代理已连接（${esc(pInfo.server || "scripts/server.py")}）</strong>${serverKeys.length ? ` · 已加载：<code>${esc(serverKeys.join(", "))}</code>` : ""}`;
      syncBtn.hidden = isCloud;
    } else {
      banner.className = "proxy-banner static";
      banner.innerHTML = "🟡 <strong>当前为离线/静态直连模式</strong>：天气、汇率与基础图文均可直接读取。";
      syncBtn.hidden = true;
    }
    [["amapKey", "badge-amapKey"], ["googlePlacesKey", "badge-googlePlacesKey"], ["tripadvisorKey", "badge-tripadvisorKey"]].forEach(([keyName, elId]) => {
      const el = document.getElementById(elId);
      if (!el) return;
      const inServer = !!pInfo.configuredOnServer?.[keyName];
      const inLocal = !!(cfg[keyName] || "").trim();
      el.textContent = inServer ? "云端已生效" : inLocal ? "本机已配置" : "未配置";
      el.className = `provider-badge ${inServer || inLocal ? "" : "muted"}`;
    });
  }

  function closeApiModal() { document.getElementById("apiModal").hidden = true; }
  function openInstallModal() {
    const nb = document.getElementById("nativeInstallBox");
    if (nb) nb.hidden = !state.deferredInstallPrompt;
    document.getElementById("installModal").hidden = false;
  }
  function closeInstallModal() { document.getElementById("installModal").hidden = true; }

  function setupPwaSupport() {
    if ("serviceWorker" in navigator && /^https?:$/i.test(window.location.protocol)) {
      window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
    }
    window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); state.deferredInstallPrompt = e; });
    window.addEventListener("appinstalled", () => { state.deferredInstallPrompt = null; closeInstallModal(); showToast("🎉 「瑜游记」已安装到主屏幕！"); });
    const syncOnline = () => { const b = document.getElementById("offlineBanner"); if (b) b.hidden = navigator.onLine !== false; };
    window.addEventListener("online", syncOnline);
    window.addEventListener("offline", syncOnline);
    syncOnline();
  }

  // --- Main Render Dispatcher ---
  function renderCurrentView() {
    cleanupGuideWidgets();
    window.TravelSubapps?.cleanupMapEngines?.();
    updateTopbarNav();
    renderDestinationList();
    const main = document.getElementById("mainContent");
    const subCtx = {
      manifest, guides,
      onOpenGuide: (id) => selectDestination(id),
      openApiModal, showToast, bindLightboxTriggers,
    };

    if (state.view === "home") {
      document.title = "瑜游记 YuYouJi — 中国大陆与港澳实景深度旅行攻略";
      renderHomeView(main);
    } else if (state.view === "workbench") {
      document.title = "出行决策工作台 · 瑜游记 YuYouJi";
      renderWorkbenchView(main);
    } else if (state.view === "routes") {
      document.title = "热门成熟路线库 · 瑜游记 YuYouJi";
      renderRoutesView(main);
    } else if (state.view === "overview") {
      document.title = "全国路线图与更新日志 · 瑜游记";
      renderOverviewView(main);
    } else if (state.view === "bookmarks") {
      document.title = "我的心愿单与笔记 · 瑜游记";
      renderBookmarksView(main);
    } else if (["map", "food", "plan", "api"].includes(state.view) && window.TravelSubapps) {
      main.innerHTML = `<div class="subapp-shell" id="subappMount"></div>`;
      const mount = document.getElementById("subappMount");
      if (state.view === "map") { document.title = "3D 卫星地球与旅行地图 · 瑜游记"; window.TravelSubapps.renderMapSubapp(mount, subCtx); }
      if (state.view === "food") { document.title = "地道寻味图鉴 · 瑜游记"; window.TravelSubapps.renderFoodSubapp(mount, subCtx); }
      if (state.view === "plan") { document.title = "行程排期与预算工坊 · 瑜游记"; window.TravelSubapps.renderPlanSubapp(mount, subCtx); }
      if (state.view === "api") { document.title = "开放数据 API · 瑜游记"; window.TravelSubapps.renderApiSubapp(mount, subCtx); }
    } else {
      const d = manifest.destinations.find((x) => x.id === state.selectedId);
      document.title = `${d?.name || "城市"}旅游攻略 · 瑜游记 YuYouJi`;
      renderGuideView(main, state.selectedId);
    }
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  // --- Boot & Event Wiring ---
  function bindEvents() {
    document.getElementById("brandHomeBtn")?.addEventListener("click", () => navigateToSubsite("home"));
    document.getElementById("sidebarBrandBtn")?.addEventListener("click", () => { closeMobileSidebar(); navigateToSubsite("home"); });

    document.querySelectorAll("#ecosystemNav [data-view]").forEach((btn) =>
      btn.addEventListener("click", () => navigateToSubsite(btn.dataset.view))
    );
    document.querySelectorAll("footer [data-footer-nav]").forEach((btn) =>
      btn.addEventListener("click", () => navigateToSubsite(btn.dataset.footerNav))
    );
    document.getElementById("mobileTabbar")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-tab]");
      if (!btn) return;
      navigateToSubsite(btn.dataset.tab);
    });

    // Directory Drawer
    document.getElementById("openSidebarBtn")?.addEventListener("click", openMobileSidebar);
    document.getElementById("closeSidebarBtn")?.addEventListener("click", closeMobileSidebar);
    document.getElementById("sidebarBackdrop")?.addEventListener("click", closeMobileSidebar);
    document.getElementById("regionChips")?.addEventListener("click", (e) => {
      const chip = e.target.closest("[data-region]");
      if (!chip) return;
      state.regionFilter = chip.dataset.region;
      renderRegionChips();
      renderDestinationList();
    });
    document.getElementById("statusFilterGroup")?.addEventListener("click", (e) => {
      const tab = e.target.closest("[data-status]");
      if (!tab) return;
      state.statusFilter = tab.dataset.status;
      document.querySelectorAll(".status-tab").forEach((t) => { t.classList.toggle("active", t === tab); t.setAttribute("aria-selected", String(t === tab)); });
      renderDestinationList();
    });
    const searchInput = document.getElementById("searchInput");
    const clearSearchBtn = document.getElementById("clearSearchBtn");
    searchInput?.addEventListener("input", () => { state.searchQuery = searchInput.value.trim(); clearSearchBtn.hidden = !state.searchQuery; renderDestinationList(); });
    clearSearchBtn?.addEventListener("click", () => { searchInput.value = ""; state.searchQuery = ""; clearSearchBtn.hidden = true; renderDestinationList(); });
    document.getElementById("destinationList")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-id]");
      if (btn) selectDestination(btn.dataset.id);
    });
    document.getElementById("openOverviewBtn")?.addEventListener("click", () => { closeMobileSidebar(); navigateToSubsite("overview"); });
    document.getElementById("openBookmarksSidebarBtn")?.addEventListener("click", () => { closeMobileSidebar(); navigateToSubsite("bookmarks"); });
    document.getElementById("openInstallSidebarBtn")?.addEventListener("click", () => { closeMobileSidebar(); openInstallModal(); });

    // Trip Drawer
    document.getElementById("openTripDrawerBtn")?.addEventListener("click", openTripDrawer);
    document.getElementById("closeTripDrawerBtn")?.addEventListener("click", closeTripDrawer);
    document.getElementById("drawerBackdrop")?.addEventListener("click", closeTripDrawer);
    document.getElementById("clearTripBtn")?.addEventListener("click", () => {
      const plans = getTripPlans();
      delete plans[state.drawerCityId];
      saveTripPlans(plans);
      renderTripDrawer();
      showToast("已清空当前城市行程");
    });
    document.getElementById("openFullPlannerBtn")?.addEventListener("click", () => {
      closeTripDrawer();
      navigateToSubsite("plan");
    });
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
    document.getElementById("triggerNativeInstallBtn")?.addEventListener("click", async () => {
      if (!state.deferredInstallPrompt) return;
      state.deferredInstallPrompt.prompt();
      await state.deferredInstallPrompt.userChoice;
      state.deferredInstallPrompt = null;
      closeInstallModal();
    });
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
      window.TravelApiConnectors.saveConfig(readDraftApiConfig());
      closeApiModal();
      showToast("API 配置已保存，正在刷新实时数据…");
      if (state.view === "guide" && guides[state.selectedId]) hydrateLiveApis(guides[state.selectedId], true);
    });
    document.getElementById("syncServerKeysBtn")?.addEventListener("click", async () => {
      const draft = readDraftApiConfig();
      window.TravelApiConnectors.saveConfig(draft);
      const res = await window.TravelApiConnectors.saveKeysToLocalServer(draft);
      showToast(res?.ok ? "已同步保存至 config/api_keys.local.json" : (res?.message || "写入失败"));
    });
    document.getElementById("resetApiConfigBtn")?.addEventListener("click", () => {
      window.TravelApiConnectors.resetConfig();
      closeApiModal();
      showToast("已恢复默认数据源配置");
    });

    // Day/Night Theme
    const themeBtn = document.getElementById("themeToggleBtn");
    const applyTheme = (mode) => {
      const isDark = mode === "dark";
      document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
      if (themeBtn) themeBtn.textContent = isDark ? "☀️" : "🌙";
      localStorage.setItem("yuyouji_theme_v1", isDark ? "dark" : "light");
    };
    applyTheme(localStorage.getItem("yuyouji_theme_v1") || "light");
    themeBtn?.addEventListener("click", () => {
      const cur = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
      applyTheme(cur);
      showToast(cur === "dark" ? "🌙 已切换至墨韵夜间主题" : "☀️ 已切换至宣纸日间主题");
    });

    // Lightbox & Keyboard Shortcuts
    document.getElementById("lightboxCloseBtn")?.addEventListener("click", closeLightbox);
    document.getElementById("lightboxPrevBtn")?.addEventListener("click", () => openLightbox(state.lightboxIndex - 1));
    document.getElementById("lightboxNextBtn")?.addEventListener("click", () => openLightbox(state.lightboxIndex + 1));
    document.getElementById("lightbox")?.addEventListener("click", (e) => { if (e.target.id === "lightbox") closeLightbox(); });
    window.addEventListener("hashchange", () => {
      const next = detectInitialRoute();
      state.view = next.view;
      if (next.cityId) state.selectedId = next.cityId;
      state.citySubdomain = next.citySubdomain;
      renderCurrentView();
    });
    document.addEventListener("keydown", (e) => {
      const lbOpen = !document.getElementById("lightbox").hidden;
      const modalOpen = !document.getElementById("apiModal").hidden || !document.getElementById("installModal").hidden || !document.getElementById("wishlistModal").hidden;
      if (e.key === "Escape") {
        if (lbOpen) closeLightbox();
        else { closeApiModal(); closeInstallModal(); document.getElementById("wishlistModal").hidden = true; closeTripDrawer(); closeMobileSidebar(); }
      } else if (lbOpen && e.key === "ArrowLeft") openLightbox(state.lightboxIndex - 1);
      else if (lbOpen && e.key === "ArrowRight") openLightbox(state.lightboxIndex + 1);
      else if (e.key === "/" && !lbOpen && !modalOpen && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName || "")) {
        e.preventDefault();
        openMobileSidebar();
        setTimeout(() => searchInput?.focus(), 60);
      }
    });

    // Expand folded blocks on Print
    let printSaved = null;
    window.addEventListener("beforeprint", () => {
      const closed = Array.from(document.querySelectorAll("details.editorial-fold, details.tip-fold, details.card-detail-fold")).filter((d) => !d.open);
      const extras = Array.from(document.querySelectorAll("[data-extra-landmark], [data-extra-food], [data-extra-review]")).filter((el) => el.hidden);
      closed.forEach((d) => { d.open = true; });
      extras.forEach((el) => { el.hidden = false; });
      printSaved = { closed, extras };
    });
    window.addEventListener("afterprint", () => {
      if (!printSaved) return;
      printSaved.closed.forEach((d) => { d.open = false; });
      printSaved.extras.forEach((el) => { el.hidden = true; });
      printSaved = null;
    });
  }

  const metaEl = document.getElementById("footerBuiltMeta");
  if (metaEl) metaEl.textContent = `最新数据：${manifest.stats.builtAt} · 已收录 ${manifest.stats.unlockedCount} 城`;

  renderSidebarStats();
  renderRegionChips();
  setupPwaSupport();
  bindEvents();
  syncHeaderCounts();
  renderCurrentView();
})();
