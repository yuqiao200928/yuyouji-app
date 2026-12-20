/**
 * 山海行纪 · 主交互应用（完整多源 API 版）
 * - 目录筛选（八大地理区域 + 状态 + 即时搜索）
 * - 目的地杂志化排版 + 页内目录 + 多日连载进度
 * - 实时天气与 5 日预报（Open-Meteo 免 Key）+ 港澳实时汇率换算器（免 Key）
 * - 平台真实评价筛选 + Google Places / TripAdvisor 实时点评融合 + 个人收藏笔记
 * - 卡片快捷跳转（小红书 / 大众点评 / OpenRice / 高德地图）+ 高德 POI 实时评分与商户实拍图
 * - API 控制台 + 一键连通性与延迟诊断 + 本地密钥同步
 * - 全屏图片灯箱 + 打印/导出 PDF
 */

(function () {
  const BOOKMARK_KEY = "shanhai_travel_bookmarks_v1";
  const NOTES_KEY = "shanhai_travel_notes_v1";
  const WALKS_URL = "https://walks.yuyouji.app/";

  const DATA = window.TRAVEL_ATLAS_DATA;
  if (!DATA || !DATA.manifest) {
    document.getElementById("mainContent").innerHTML =
      '<div class="planned-preview"><h1>数据未加载</h1><p>请先在工作区运行 <code>python3 scripts/build_site.py</code> 生成 <code>data/bundle.js</code>。</p></div>';
    return;
  }

  const manifest = DATA.manifest;
  const guides = DATA.guides || {};
  let activeRouteMapCtrl = null;

  function cleanupGuideWidgets() {
    if (activeRouteMapCtrl) {
      try { activeRouteMapCtrl.destroy(); } catch {}
      activeRouteMapCtrl = null;
    }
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
    if (sub && CITY_SUBDOMAIN_MAP[sub]) {
      return { view: "guide", cityId: CITY_SUBDOMAIN_MAP[sub], citySubdomain: `${sub}.yuyouji.app` };
    }
    const pathSlug = path.replace(/^\/+/, "").toLowerCase();
    if (pathSlug && CITY_SUBDOMAIN_MAP[pathSlug]) {
      return { view: "guide", cityId: CITY_SUBDOMAIN_MAP[pathSlug], citySubdomain: null };
    }
    if (hash === "overview") return { view: "overview", cityId: null, citySubdomain: null };
    if (hash === "bookmarks") return { view: "bookmarks", cityId: null, citySubdomain: null };
    if (hash === "home") return { view: "home", cityId: null, citySubdomain: null };
    if (hash && manifest.destinations.some((d) => d.id === hash)) {
      return { view: "guide", cityId: hash, citySubdomain: null };
    }
    return { view: "home", cityId: null, citySubdomain: null };
  }

  const initialRoute = detectInitialRoute();

  const state = {
    view: initialRoute.view, // "home" | "guide" | "map" | "food" | "plan" | "api" | "overview" | "bookmarks"
    selectedId: initialRoute.cityId || pickInitialDestination(),
    citySubdomain: initialRoute.citySubdomain,
    regionFilter: "全部",
    statusFilter: "all", // "all" | "unlocked" | "planned"
    searchQuery: "",
    homeTheme: "all",
    homeRegion: "全部",
    homeSearch: "",
    landmarkCategory: "全部",
    reviewPlatform: "全部",
    liveReviewsByCity: {},
    extraLivePhotosByCity: {},
    lightboxItems: [],
    lightboxIndex: 0,
    deferredInstallPrompt: null,
  };

  function isProdApexOrSubdomain() {
    const h = window.location.hostname.toLowerCase();
    return h === "yuyouji.app" || h.endsWith(".yuyouji.app");
  }

  function navigateToSubsite(viewName) {
    if (isProdApexOrSubdomain()) {
      const activeCity = state.selectedId || pickInitialDestination();
      const targetMap = {
        home: "https://yuyouji.app/",
        guide: `https://yuyouji.app/#${encodeURIComponent(activeCity)}`,
        map: "https://map.yuyouji.app/",
        food: "https://food.yuyouji.app/",
        plan: "https://plan.yuyouji.app/",
        api: "https://api.yuyouji.app/",
        overview: "https://yuyouji.app/#overview",
      };
      const curHost = window.location.hostname.toLowerCase();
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
      if (history.replaceState) {
        history.replaceState(null, "", window.location.pathname + window.location.search);
      }
    } else if (viewName === "guide") {
      state.selectedId = state.selectedId || pickInitialDestination();
      if (history.replaceState && state.selectedId) {
        history.replaceState(null, "", `#${encodeURIComponent(state.selectedId)}`);
      }
    } else if (history.replaceState && ["map", "food", "plan", "api", "overview", "bookmarks"].includes(viewName)) {
      history.replaceState(null, "", `#${viewName}`);
    }
    renderCurrentView();
  }

  function pickInitialDestination() {
    const hash = decodeURIComponent((window.location.hash || "").replace(/^#/, ""));
    if (hash && manifest.destinations.some((d) => d.id === hash)) {
      return hash;
    }
    const inProgress = manifest.destinations.find((d) => d.status === "in-progress");
    if (inProgress) return inProgress.id;
    const completed = manifest.destinations.find((d) => d.status === "completed");
    if (completed) return completed.id;
    return manifest.destinations[0]?.id || "";
  }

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

  function getBookmarks() {
    try {
      return JSON.parse(localStorage.getItem(BOOKMARK_KEY) || "[]");
    } catch {
      return [];
    }
  }

  function toggleBookmark(cityId) {
    const list = getBookmarks();
    const idx = list.indexOf(cityId);
    if (idx >= 0) {
      list.splice(idx, 1);
      showToast("已取消收藏");
    } else {
      list.push(cityId);
      showToast("已加入我的旅行收藏");
    }
    localStorage.setItem(BOOKMARK_KEY, JSON.stringify(list));
    renderCurrentView();
  }

  function getNotesMap() {
    try {
      return JSON.parse(localStorage.getItem(NOTES_KEY) || "{}");
    } catch {
      return {};
    }
  }

  function saveCityNote(cityId, text) {
    const map = getNotesMap();
    if (text.trim()) map[cityId] = text;
    else delete map[cityId];
    localStorage.setItem(NOTES_KEY, JSON.stringify(map));
    showToast("个人旅行笔记已保存至本机");
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.hidden = true;
    }, 2800);
  }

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

  function statusBadgeHtml(dest) {
    if (dest.status === "completed") {
      return '<span class="dest-status-badge completed">✓ 已完结</span>';
    }
    if (dest.status === "in-progress") {
      return `<span class="dest-status-badge in-progress">连载 ${dest.currentStage}/${dest.totalStages}</span>`;
    }
    return `<span class="dest-status-badge planned">${dest.mode === "single-day" ? "1日篇" : "3日深"}</span>`;
  }

  function buildPlatformLinksHtml(cityName, itemName, region, isFood) {
    const q = encodeURIComponent(`${cityName} ${itemName}`);
    const amapQ = encodeURIComponent(`${cityName} ${itemName}`);
    const links = [
      { label: "小红书笔记 ↗", url: `https://www.xiaohongshu.com/search_result?keyword=${q}` },
      { label: "马蜂窝攻略 ↗", url: `https://www.mafengwo.cn/search/q.php?q=${q}` },
      { label: "高德位置 ↗", url: `https://www.amap.com/search?query=${amapQ}` },
    ];
    if (region === "港澳" && isFood) {
      const orBase = cityName.includes("澳门")
        ? "https://www.openrice.com/zh/macau/restaurants?what="
        : "https://www.openrice.com/zh/hongkong/restaurants?what=";
      links.splice(1, 0, { label: "OpenRice 实评 ↗", url: `${orBase}${encodeURIComponent(itemName)}` });
    }
    return `
      <div class="card-platform-links">
        ${links
          .map(
            (l) =>
              `<a class="ext-chip-link" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.label)}</a>`
          )
          .join("")}
      </div>
    `;
  }

  // Render Sidebar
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
      </div>
    `;
  }

  function renderRegionChips() {
    const container = document.getElementById("regionChips");
    const regions = ["全部", ...(manifest.regions || [])];
    container.innerHTML = regions
      .map(
        (r) =>
          `<button class="region-chip ${state.regionFilter === r ? "active" : ""}" data-region="${esc(r)}">${esc(r)}</button>`
      )
      .join("");
  }

  function matchesSearch(dest, q) {
    if (!q) return true;
    const term = q.toLowerCase();
    const base = `${dest.name} ${dest.region} ${dest.province} ${dest.tagline}`.toLowerCase();
    if (base.includes(term)) return true;

    const g = guides[dest.id];
    if (!g) return false;
    const extra = [
      g.englishName,
      g.overview,
      ...(g.hero?.tags || []),
      ...(g.landmarks?.items || []).map((x) => `${x.name} ${x.district} ${x.category}`),
      ...(g.foods?.items || []).map((x) => `${x.name} ${x.type} ${(x.mustOrder || []).join(" ")}`),
    ]
      .join(" ")
      .toLowerCase();
    return extra.includes(term);
  }

  function renderDestinationList() {
    const container = document.getElementById("destinationList");
    const filtered = manifest.destinations.filter((d) => {
      if (state.regionFilter !== "全部" && d.region !== state.regionFilter) return false;
      if (state.statusFilter === "unlocked" && d.status === "planned") return false;
      if (state.statusFilter === "planned" && d.status !== "planned") return false;
      return matchesSearch(d, state.searchQuery);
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
          </button>
        `;
      })
      .join("");
  }

  async function updateApiStatusDot() {
    const dot = document.getElementById("apiStatusDot");
    if (!dot) return;
    const cfg = window.TravelApiConnectors.getConfig();
    const pInfo = await window.TravelApiConnectors.detectProxy();
    const hasAny =
      cfg.enableWeather ||
      cfg.enableFx ||
      cfg.enableWiki ||
      window.TravelApiConnectors.hasProviderKey("amapKey") ||
      window.TravelApiConnectors.hasProviderKey("googlePlacesKey") ||
      window.TravelApiConnectors.hasProviderKey("tripadvisorKey") ||
      window.TravelApiConnectors.hasProviderKey("unsplashKey") ||
      window.TravelApiConnectors.hasProviderKey("pexelsKey");
    dot.classList.toggle("off", !hasAny);
    const btn = document.getElementById("openApiModalBtn");
    if (btn) {
      btn.title = pInfo.available
        ? "云端/本地代理已连接"
        : "纯静态模式（实时天气/汇率/百科已就绪）";
    }
  }

  function updateTopbarNav() {
    document.querySelectorAll(".view-pill").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.view === state.view);
    });
    document.querySelectorAll(".tabbar-btn[data-tab]").forEach((btn) => {
      const tab = btn.dataset.tab;
      btn.classList.toggle("active", tab === state.view);
    });

    const bc = document.getElementById("breadcrumb");
    if (state.view === "home") {
      bc.innerHTML = `瑜游记 / <strong>山海行纪 · 首页精选</strong>`;
      document.title = "瑜游记 · 山海行纪 — 中国大陆与港澳实景旅游攻略";
    } else if (state.view === "overview") {
      bc.innerHTML = `瑜游记 / <strong>全国路线图与更新日志</strong>`;
      document.title = "瑜游记 · 全国路线图与更新日志";
    } else if (state.view === "bookmarks") {
      bc.innerHTML = `瑜游记 / <strong>我的收藏与旅行笔记</strong>`;
      document.title = "瑜游记 · 我的收藏与笔记";
    } else if (state.view === "map") {
      bc.innerHTML = `map.yuyouji.app / <strong>互动旅行地图与足迹</strong>`;
      document.title = "瑜游记地图 · map.yuyouji.app";
    } else if (state.view === "food") {
      bc.innerHTML = `food.yuyouji.app / <strong>寻味美食图鉴</strong>`;
      document.title = "瑜游记寻味 · food.yuyouji.app";
    } else if (state.view === "plan") {
      bc.innerHTML = `plan.yuyouji.app / <strong>行程排期与预算</strong>`;
      document.title = "瑜游记行程规划 · plan.yuyouji.app";
    } else if (state.view === "api") {
      bc.innerHTML = `api.yuyouji.app / <strong>开放数据 API 网关</strong>`;
      document.title = "瑜游记开放 API · api.yuyouji.app";
    } else {
      const dest = manifest.destinations.find((d) => d.id === state.selectedId);
      if (dest) {
        bc.innerHTML = `${state.citySubdomain ? esc(state.citySubdomain) : "瑜游记"} / ${esc(dest.region)} / <strong>${esc(dest.name)}</strong>`;
        document.title = `${dest.name}旅游攻略 · 瑜游记 (yuyouji.app)`;
      } else {
        bc.textContent = "瑜游记";
      }
    }
  }

  function renderReviewsGrid(guide) {
    const staticReviews = guide.reviews?.items || [];
    const liveReviews = state.liveReviewsByCity[guide.id] || [];
    const userReviews = window.TravelInteractive ? window.TravelInteractive.getUserReviews(guide.id) : [];
    const allReviews = [...userReviews, ...liveReviews, ...staticReviews];

    const platforms = ["全部", ...new Set(allReviews.map((x) => x.platform).filter(Boolean))];
    if (!platforms.includes(state.reviewPlatform)) state.reviewPlatform = "全部";
    const visibleReviews =
      state.reviewPlatform === "全部"
        ? allReviews
        : allReviews.filter((x) => x.platform === state.reviewPlatform);

    const rowEl = document.getElementById("reviewPlatformRow");
    const gridEl = document.getElementById("reviewsGridContainer");
    const tocCountEl = document.getElementById("tocReviewCount");
    if (tocCountEl) tocCountEl.textContent = String(allReviews.length);

    if (rowEl) {
      rowEl.innerHTML = platforms
        .map(
          (p) =>
            `<button class="filter-pill ${state.reviewPlatform === p ? "active" : ""}" data-rev-platform="${esc(p)}">${esc(p)}</button>`
        )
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
                  <span class="review-rating">★ ${esc(rev.rating || "-")} / 5 · ${esc(rev.topic || "")}</span>
                  ${rev.isUserOwn ? `<button class="btn ghost btn-xs" data-del-urev="${esc(rev.id)}">删除</button>` : ""}
                </div>
              </div>
              <div class="review-target">${esc(rev.target || "")}</div>
              <blockquote class="review-quote is-clamped" title="点击展开或收起全文">“${esc(rev.quote || "")}”</blockquote>
              ${
                hasProsCons
                  ? `
                <div class="pros-cons-grid">
                  <div class="pros-box">
                    <strong>👍 好评亮点</strong>
                    <ul>${(rev.pros || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
                  </div>
                  <div class="cons-box">
                    <strong>⚠️ 槽点避坑</strong>
                    <ul>${(rev.cons || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
                  </div>
                </div>`
                  : ""
              }
              <div class="review-footer">
                <span>${esc(rev.author ? `${rev.author} · ` : "")}${esc(rev.sourceLabel || "")}</span>
                <span style="display:flex;align-items:center;gap:8px;">
                  <button class="btn ghost btn-xs" data-react-key="${esc(reactKey)}">${liked ? "👍 已赞有用" : "👍 有用"}</button>
                  ${esc(rev.date || "")}
                  ${srcUrl ? ` · <a class="wiki-link" style="margin:0;" href="${esc(srcUrl)}" target="_blank" rel="noopener noreferrer">原帖 ↗</a>` : ""}
                </span>
              </div>
            </div>`;
        })
        .join("");

      gridEl.querySelectorAll(".review-quote").forEach((bq) =>
        bq.addEventListener("click", () => {
          bq.classList.toggle("is-clamped");
        })
      );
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
        toggleWrapEl.innerHTML = `<button type="button" class="btn ghost btn-sm" id="toggleExtraReviewsBtn">展开其余 ${extraCount} 条真实评价 ▾</button>`;
        const tBtn = document.getElementById("toggleExtraReviewsBtn");
        tBtn?.addEventListener("click", () => {
          const expanded = tBtn.dataset.expanded === "1";
          gridEl?.querySelectorAll("[data-extra-review]").forEach((el) => {
            el.hidden = expanded;
          });
          tBtn.dataset.expanded = expanded ? "0" : "1";
          tBtn.textContent = expanded ? `展开其余 ${extraCount} 条真实评价 ▾` : "收起其余评价 ▴";
        });
      } else {
        toggleWrapEl.innerHTML = "";
      }
    }
  }

  // Helpers for Scannable Folding & Lead Extraction
  function splitQuickFact(rawVal) {
    const s = String(rawVal || "").trim();
    if (!s) return { headline: "", detail: "" };
    if (s.length <= 42) return { headline: s, detail: "" };

    // Multi-season clauses like "3–5 月（...）；9–11 月（...）"
    if (s.includes("；") && (s.includes("（") || s.includes("("))) {
      const clauses = s
        .split("；")
        .map((c) => c.trim())
        .filter(Boolean);
      const shortHeads = [];
      for (const c of clauses.slice(0, 2)) {
        const head = c.split(/[（(]/, 1)[0].trim();
        if (head && head.length <= 16) shortHeads.push(head);
      }
      if (shortHeads.length >= 2) {
        return { headline: shortHeads.join(" · "), detail: s };
      }
    }

    // Lead before first parenthesis or colon
    const match = s.match(/^([^（(:：]{2,28})[（(:：]/);
    if (match && match[1]) {
      return { headline: match[1].trim(), detail: s };
    }
    return { headline: `${s.slice(0, 26).trim()}…`, detail: s };
  }

  function formatFactBullets(detail) {
    const s = String(detail || "").trim();
    if (!s) return "";
    if (/[①②③④⑤]/.test(s)) {
      const parts = s.split(/(?=[①②③④⑤])/).map((p) => p.trim()).filter(Boolean);
      if (parts.length > 1) {
        return parts.map((p) => `<div class="fact-detail-line">${esc(p.replace(/；$/, ""))}</div>`).join("");
      }
    }
    if (s.includes("；")) {
      const parts = s.split("；").map((p) => p.trim()).filter(Boolean);
      if (parts.length > 1 && parts.every((p) => p.length >= 6)) {
        return parts.map((p) => `<div class="fact-detail-line">· ${esc(p)}</div>`).join("");
      }
    }
    return `<div class="fact-detail-line">${esc(s)}</div>`;
  }

  function renderQuickFactCard(icon, label, rawVal) {
    const { headline, detail } = splitQuickFact(rawVal);
    if (!detail) {
      return `
        <div class="fact-card">
          <div class="fact-label"><span>${icon}</span><span>${esc(label)}</span></div>
          <div class="fact-headline">${esc(headline)}</div>
        </div>`;
    }
    return `
      <div class="fact-card">
        <div class="fact-label"><span>${icon}</span><span>${esc(label)}</span></div>
        <div class="fact-headline">${esc(headline)}</div>
        <details class="fact-fold">
          <summary>详情</summary>
          <div class="fact-detail">${formatFactBullets(detail)}</div>
        </details>
      </div>`;
  }

  function shortTicket(raw) {
    const s = String(raw || "").trim();
    if (!s) return "详见现场";
    const head = s.split(/[（(；，,|]/, 1)[0].trim();
    if (!head) return s.slice(0, 18);
    return head.length > 20 ? `${head.slice(0, 19)}…` : head;
  }

  // Homepage Theme Filters & View
  const HOME_THEMES = [
    { id: "all", label: "✨ 全部" },
    { id: "ancient", label: "🏛️ 古都人文" },
    { id: "water", label: "🏮 江南与古镇" },
    { id: "food", label: "🍜 寻味碳水" },
    { id: "metro", label: "🌃 都会海港" },
    { id: "weekend", label: "⚡ 周末 1–2 天" },
  ];

  const HOME_THEME_KEYWORDS = {
    ancient: ["古都", "城墙", "石窟", "故宫", "博物馆", "历史", "六朝", "丝路", "晋商", "秦汉", "大唐", "宋元", "兵马俑", "胡同", "唐楼"],
    water: ["园林", "江南", "水乡", "古村", "古镇", "西湖", "洱海", "瓷都", "水墨", "评弹", "拙政园", "宏村", "徽派"],
    food: ["美食", "早茶", "火锅", "茶餐厅", "牛肉火锅", "双皮奶", "小吃", "碳水", "夜宵", "烤肉", "煲仔饭", "顺德", "潮州", "延吉"],
    metro: ["维港", "摩登", "天际线", "夜景", "外滩", "海港", "立体都会", "葡韵", "洋房", "江城", "洪崖洞", "东方明珠"],
  };

  function matchesHomeTheme(dest, themeId) {
    if (themeId === "all") return true;
    if (themeId === "weekend") {
      return dest.mode === "single-day" || /[12]/.test(dest.daysShort || "");
    }
    const g = guides[dest.id];
    const tags = dest.tags || g?.hero?.tags || [];
    const blob = `${dest.name} ${dest.region} ${dest.province} ${dest.tagline || ""} ${tags.join(" ")} ${(g?.overview || "").slice(0, 120)}`;
    const kws = HOME_THEME_KEYWORDS[themeId] || [];
    return kws.some((kw) => blob.includes(kw));
  }

  function matchesHomeSearch(dest, q) {
    if (!q) return true;
    const term = q.trim().toLowerCase();
    if (!term) return true;
    const tags = dest.tags || [];
    const base = `${dest.name} ${dest.englishName || ""} ${dest.region} ${dest.province} ${dest.tagline || ""} ${tags.join(" ")}`.toLowerCase();
    if (base.includes(term)) return true;
    return matchesSearch(dest, term);
  }

  function renderHomeCityWallBody() {
    const body = document.getElementById("homeCityWallBody");
    const countEl = document.getElementById("homeCityCount");
    const resetBtn = document.getElementById("homeResetFiltersBtn");
    if (!body) return;

    const bookmarks = getBookmarks();
    const unlocked = manifest.destinations.filter((d) => d.status !== "planned" || guides[d.id]);
    const filtered = unlocked.filter((d) => {
      if (state.homeRegion !== "全部" && d.region !== state.homeRegion) return false;
      if (!matchesHomeTheme(d, state.homeTheme)) return false;
      return matchesHomeSearch(d, state.homeSearch);
    });

    const isFiltered = state.homeRegion !== "全部" || state.homeTheme !== "all" || !!state.homeSearch.trim();
    if (countEl) countEl.textContent = `共 ${filtered.length} 座实景攻略`;
    if (resetBtn) resetBtn.hidden = !isFiltered;

    if (!filtered.length) {
      body.innerHTML = `
        <div class="empty-live-box">
          没有匹配到「${esc(state.homeSearch || state.homeRegion)}」的已上线城市，试试切换主题或清空筛选。
        </div>`;
      return;
    }

    body.innerHTML = `
      <div class="home-city-grid">
        ${filtered
          .map((d) => {
            const g = guides[d.id];
            const img = safeUrl(d.heroImage || g?.hero?.image);
            const enName = d.englishName || g?.englishName || "";
            const days = d.daysShort || (d.mode === "single-day" ? "1–2 天" : "2–4 天");
            const lmCount = d.landmarkCount ?? (g?.landmarks?.items || []).length;
            const fdCount = d.foodCount ?? (g?.foods?.items || []).length;
            const tags = (d.tags || g?.hero?.tags || []).slice(0, 2);
            const isSaved = bookmarks.includes(d.id);
            const badgeText = d.status === "completed" ? "✓ 完结" : `连载 ${d.currentStage}/${d.totalStages}`;
            const badgeCls = d.status === "completed" ? "completed" : "in-progress";
            return `
              <button type="button" class="home-city-card" data-home-open="${esc(d.id)}">
                <div class="home-city-media">
                  ${img ? `<img loading="lazy" decoding="async" src="${esc(img)}" alt="${esc(d.name)}" />` : ""}
                  <span class="media-badge-tl">${esc(d.region)}</span>
                  <span class="home-city-status ${badgeCls}">${isSaved ? "★ " : ""}${badgeText}</span>
                </div>
                <div class="home-city-body">
                  <div class="home-city-title-row">
                    <div class="home-city-names">
                      <h3>${esc(d.name)}</h3>
                      ${enName ? `<span class="home-city-en">${esc(enName)}</span>` : ""}
                    </div>
                    <span class="home-city-days">${esc(days)}</span>
                  </div>
                  <p class="home-city-tagline line-clamp-1">${esc(d.tagline || "")}</p>
                  <div class="home-city-meta">
                    <div class="home-mini-tags">
                      ${tags.map((t) => `<span>#${esc(t)}</span>`).join("")}
                    </div>
                    <span class="home-city-counts">📍${lmCount} · 🍜${fdCount}</span>
                  </div>
                </div>
              </button>`;
          })
          .join("")}
      </div>`;

    body.querySelectorAll("[data-home-open]").forEach((btn) =>
      btn.addEventListener("click", () => selectDestination(btn.dataset.homeOpen))
    );
  }

  function renderHomeView() {
    const main = document.getElementById("mainContent");
    const s = manifest.stats;
    const destinations = manifest.destinations || [];
    const unlocked = destinations.filter((d) => d.status !== "planned" || guides[d.id]);
    const completed = unlocked.filter((d) => d.status === "completed");
    const inProgress = unlocked.filter((d) => d.status === "in-progress");
    const planned = destinations.filter((d) => d.status === "planned" && !guides[d.id]);

    const sortedCompleted = [...completed].sort((a, b) =>
      String(b.lastUpdated || "").localeCompare(String(a.lastUpdated || ""))
    );
    const spotlight = sortedCompleted[0] || unlocked[0];
    const spotGuide = spotlight ? guides[spotlight.id] : null;
    const spotImg = safeUrl(spotlight?.heroImage || spotGuide?.hero?.image);
    const ongoing = inProgress[0] || null;
    const regions = ["全部", ...(manifest.regions || [])];

    main.innerHTML = `
      <div class="home-page">
        <section class="home-hero-grid" aria-label="本期精选与探索">
          ${
            spotlight
              ? `
            <div class="home-spotlight-card" role="button" tabindex="0" data-home-open="${esc(spotlight.id)}">
              ${spotImg ? `<img class="home-spotlight-img" src="${esc(spotImg)}" alt="${esc(spotlight.name)}" />` : ""}
              <div class="home-spotlight-scrim"></div>
              <div class="home-spotlight-body">
                <div class="home-spotlight-top">
                  <span class="hero-badge">本期精选 · ${spotlight.status === "completed" ? "深度完结" : `连载 ${spotlight.currentStage}/${spotlight.totalStages}`}</span>
                  ${
                    ongoing
                      ? `<button type="button" class="home-ongoing-pill" data-home-ongoing="${esc(ongoing.id)}">✍️ 正在连载：${esc(ongoing.name)} ${ongoing.currentStage}/${ongoing.totalStages} →</button>`
                      : ""
                  }
                </div>
                <div class="home-spotlight-title-row">
                  <h1>${esc(spotlight.name)}</h1>
                  ${spotlight.englishName ? `<span class="hero-en">${esc(spotlight.englishName)}</span>` : ""}
                </div>
                <p class="home-spotlight-sub">${esc(spotlight.tagline || "")}</p>
                <div class="home-spotlight-footer">
                  <div class="home-spotlight-metrics">
                    ${spotlight.daysShort ? `<span>🗓️ ${esc(spotlight.daysShort)}</span>` : ""}
                    <span>📍 ${spotlight.landmarkCount ?? (spotGuide?.landmarks?.items || []).length} 机位</span>
                    <span>🍜 ${spotlight.foodCount ?? (spotGuide?.foods?.items || []).length} 老店</span>
                  </div>
                  <span class="home-spotlight-cta">阅读本篇攻略 →</span>
                </div>
              </div>
            </div>`
              : ""
          }

          <div class="home-finder-card">
            <div>
              <div class="section-kicker">SHANHAI ATLAS · EDITORIAL GUIDE</div>
              <h2 class="home-finder-title">山海行纪 · 实景深度旅行志</h2>
              <div class="home-stats-strip">已上线 <strong>${s.unlockedCount}</strong> 城 · ${s.totalLandmarks} 处机位 · ${s.totalFoods} 家老店</div>
            </div>

            <div class="search-box home-search-box">
              <span class="search-icon" aria-hidden="true">⌕</span>
              <input
                type="search"
                id="homeSearchInput"
                placeholder="搜城市、园林、茶餐厅、火锅、古镇…"
                value="${esc(state.homeSearch)}"
                autocomplete="off"
              />
              <button type="button" class="clear-search" id="homeClearSearchBtn" ${state.homeSearch ? "" : "hidden"} aria-label="清空搜索">✕</button>
            </div>

            <div class="home-theme-chips" id="homeThemeChips">
              ${HOME_THEMES.map(
                (t) => `<button type="button" class="filter-pill ${state.homeTheme === t.id ? "active" : ""}" data-home-theme="${t.id}">${esc(t.label)}</button>`
              ).join("")}
            </div>

            <div class="home-finder-actions">
              <button type="button" class="btn primary btn-sm" id="homeLuckyBtn">🎲 随机摇一站</button>
              <button type="button" class="btn ghost btn-sm" data-nav-sub="map">🗺️ 3D 地球足迹</button>
            </div>
          </div>
        </section>

        <section class="home-wall-section" aria-label="已上线城市攻略">
          <div class="home-wall-head">
            <div>
              <div class="section-kicker">DESTINATIONS · 实景画廊</div>
              <h2>已上线城市 · 实景攻略</h2>
            </div>
            <div class="home-wall-meta">
              <span id="homeCityCount">共 ${unlocked.length} 座实景攻略</span>
              <button type="button" class="btn ghost btn-xs" id="homeResetFiltersBtn" hidden>重置筛选</button>
            </div>
          </div>

          <div class="filter-row home-region-row" id="homeRegionChips">
            ${regions
              .map(
                (r) => `<button type="button" class="region-chip ${state.homeRegion === r ? "active" : ""}" data-home-region="${esc(r)}">${esc(r)}</button>`
              )
              .join("")}
          </div>

          <div id="homeCityWallBody"></div>
        </section>

        <section class="home-channels-section" aria-label="专题频道">
          <div class="home-channels-grid">
            <button type="button" class="subdomain-tile compact" data-nav-sub="map">
              <span class="subdomain-host">map.yuyouji.app</span>
              <strong>🗺️ 3D 地图与足迹</strong>
              <span>NASA 卫星地球与城市点亮</span>
            </button>
            <button type="button" class="subdomain-tile compact" data-nav-sub="food">
              <span class="subdomain-host">food.yuyouji.app</span>
              <strong>🍜 跨城寻味图鉴</strong>
              <span>筛选老字号与想吃清单</span>
            </button>
            <button type="button" class="subdomain-tile compact" data-nav-sub="plan">
              <span class="subdomain-host">plan.yuyouji.app</span>
              <strong>📅 行程排期与预算</strong>
              <span>排程、打包与多币种估算</span>
            </button>
            <a class="subdomain-tile compact" href="${WALKS_URL}">
              <span class="subdomain-host">walks.yuyouji.app</span>
              <strong>山海日行 · 街区漫游</strong>
              <span>老街故事与沿途小店步行线</span>
            </a>
          </div>
        </section>

        <div class="home-folds-stack">
          ${
            planned.length
              ? `
            <details class="editorial-fold">
              <summary>
                <span class="fold-title">🗺️ 待解锁路线图预告（${planned.length} 座城市）</span>
                <span class="fold-meta">点击展开预览</span>
              </summary>
              <div class="fold-body">
                <div class="region-city-pills">
                  ${planned
                    .map(
                      (d) => `<button type="button" class="city-pill-btn" data-home-open="${esc(d.id)}"><span>${esc(d.name)}</span><span style="opacity:.7;font-size:11px;">${esc(d.region)}</span></button>`
                    )
                    .join("")}
                </div>
              </div>
            </details>`
              : ""
          }

          <details class="editorial-fold" id="homePkFold">
            <summary>
              <span class="fold-title">⚔️ 双城实时天气与预算 PK 对比器 · 个人数据备份</span>
              <span class="fold-meta">按需展开</span>
            </summary>
            <div class="fold-body">
              <div id="homeDiscoverMount"></div>
            </div>
          </details>
        </div>
      </div>
    `;

    renderHomeCityWallBody();

    main.querySelectorAll("[data-home-ongoing]").forEach((btn) =>
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        selectDestination(btn.dataset.homeOngoing);
      })
    );
    main.querySelectorAll("[data-home-open]").forEach((el) => {
      el.addEventListener("click", () => selectDestination(el.dataset.homeOpen));
      if (el.getAttribute("role") === "button") {
        el.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            selectDestination(el.dataset.homeOpen);
          }
        });
      }
    });
    main.querySelectorAll("[data-nav-sub]").forEach((btn) =>
      btn.addEventListener("click", () => navigateToSubsite(btn.dataset.navSub))
    );

    const homeSearchInput = document.getElementById("homeSearchInput");
    const homeClearBtn = document.getElementById("homeClearSearchBtn");
    homeSearchInput?.addEventListener("input", () => {
      state.homeSearch = homeSearchInput.value;
      if (homeClearBtn) homeClearBtn.hidden = !state.homeSearch;
      renderHomeCityWallBody();
    });
    homeClearBtn?.addEventListener("click", () => {
      state.homeSearch = "";
      if (homeSearchInput) homeSearchInput.value = "";
      homeClearBtn.hidden = true;
      renderHomeCityWallBody();
    });

    document.getElementById("homeThemeChips")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-home-theme]");
      if (!btn) return;
      state.homeTheme = btn.dataset.homeTheme;
      document.querySelectorAll("[data-home-theme]").forEach((b) =>
        b.classList.toggle("active", b.dataset.homeTheme === state.homeTheme)
      );
      renderHomeCityWallBody();
    });

    document.getElementById("homeRegionChips")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-home-region]");
      if (!btn) return;
      state.homeRegion = btn.dataset.homeRegion;
      document.querySelectorAll("[data-home-region]").forEach((b) =>
        b.classList.toggle("active", b.dataset.homeRegion === state.homeRegion)
      );
      renderHomeCityWallBody();
    });

    document.getElementById("homeResetFiltersBtn")?.addEventListener("click", () => {
      state.homeTheme = "all";
      state.homeRegion = "全部";
      state.homeSearch = "";
      if (homeSearchInput) homeSearchInput.value = "";
      if (homeClearBtn) homeClearBtn.hidden = true;
      document.querySelectorAll("[data-home-theme]").forEach((b) =>
        b.classList.toggle("active", b.dataset.homeTheme === "all")
      );
      document.querySelectorAll("[data-home-region]").forEach((b) =>
        b.classList.toggle("active", b.dataset.homeRegion === "全部")
      );
      renderHomeCityWallBody();
    });

    document.getElementById("homeLuckyBtn")?.addEventListener("click", () => {
      if (!unlocked.length) return;
      const pick = unlocked[Math.floor(Math.random() * unlocked.length)];
      showToast(`🎲 随机为你选定：${pick.name}（${pick.region}）`);
      selectDestination(pick.id);
    });

    const pkFold = document.getElementById("homePkFold");
    pkFold?.addEventListener("toggle", () => {
      const mount = document.getElementById("homeDiscoverMount");
      if (pkFold.open && mount && !mount.dataset.loaded && window.TravelInteractive) {
        mount.dataset.loaded = "1";
        window.TravelInteractive.renderDiscoverWidgets(mount, {
          manifest,
          guides,
          onOpenGuide: (id) => selectDestination(id),
          showToast,
        });
      }
    });
  }

  // Render View: Guide or Planned Preview
  function renderGuideView(cityId) {
    const main = document.getElementById("mainContent");
    const dest = manifest.destinations.find((d) => d.id === cityId);
    const guide = guides[cityId];

    if (!dest) {
      renderOverviewView();
      return;
    }

    if (!guide) {
      renderPlannedPreview(dest);
      return;
    }

    const bookmarks = getBookmarks();
    const isSaved = bookmarks.includes(guide.id);
    const notesMap = getNotesMap();
    const savedNote = notesMap[guide.id] || "";
    const geo = guide.geo || dest.geo || {};
    const needsFx = geo.currencyCode && geo.currencyCode !== "CNY";

    let stageCardHtml = "";
    if (guide.status !== "completed" && guide.stagePlan?.length) {
      const nextStageIdx = guide.stagePlan.findIndex((s) => s.status !== "completed");
      stageCardHtml = `
        <section class="stage-card" aria-label="连载更新进度">
          <div class="stage-card-header">
            <h2>📅 连载更新进度（第 ${guide.currentStage} / ${guide.totalStages} 阶段）</h2>
            <span class="stage-card-meta">最近更新：${esc(guide.lastUpdated)}</span>
          </div>
          <div class="stage-steps">
            ${guide.stagePlan
              .map((sp, i) => {
                const cls = sp.status === "completed" ? "completed" : i === nextStageIdx ? "next" : "";
                const statusTxt =
                  sp.status === "completed"
                    ? `✓ 已完成 (${esc(sp.completedDate || "")})`
                    : i === nextStageIdx
                    ? "⏳ 下一日自动续写"
                    : "待更新";
                return `
                  <div class="stage-step ${cls}">
                    <div class="stage-step-head">
                      <span>Day ${sp.stage}</span>
                      <span>${statusTxt}</span>
                    </div>
                    <div class="stage-step-title">${esc(sp.title)}</div>
                    <p class="stage-step-desc">${esc(sp.description)}</p>
                  </div>
                `;
              })
              .join("")}
          </div>
        </section>
      `;
    }

    const qf = guide.quickFacts || {};
    const factDefs = [
      ["🌤️", "最佳旅行季节", qf.bestSeason],
      ["🗓️", "建议游玩天数", qf.recommendedDays],
      ["💰", "参考日均预算", qf.budgetPerDay],
      ["🗣️", "语言沟通", qf.language],
      ["💳", "货币与支付", qf.currency],
      ["🚇", "交通亮点", qf.transportTip],
    ].filter((x) => x[2]);

    const allLandmarks = guide.landmarks?.items || [];
    const lmCategories = ["全部", ...new Set(allLandmarks.map((x) => x.category).filter(Boolean))];
    if (!lmCategories.includes(state.landmarkCategory)) state.landmarkCategory = "全部";
    const visibleLandmarks =
      state.landmarkCategory === "全部"
        ? allLandmarks
        : allLandmarks.filter((x) => x.category === state.landmarkCategory);

    const heroImg = safeUrl(guide.hero?.image);
    const overviewFull = String(guide.overview || "").trim();
    const firstPeriodIdx = overviewFull.indexOf("。");
    const overviewLead = firstPeriodIdx > 0 ? overviewFull.slice(0, firstPeriodIdx + 1) : overviewFull;
    const overviewRest = firstPeriodIdx > 0 ? overviewFull.slice(firstPeriodIdx + 1).trim() : "";
    const overviewNeedsFold = overviewRest.length > 70;

    const historyLead = String(guide.historyAndCulture?.summary || "").trim();
    const historyLeadNeedsFold = historyLead.length > 120;
    const timelineItems = guide.historyAndCulture?.timeline || [];
    const themeItems = guide.historyAndCulture?.culturalThemes || [];
    const nbItems = guide.historyAndCulture?.neighborhoods || [];
    const foodItems = guide.foods?.items || [];
    const tipItems = guide.practicalTips || [];

    main.innerHTML = `
      <article class="guide-article">
        <div class="guide-backbar">
          <button type="button" class="btn ghost btn-xs" id="backToHomeBtn">← 返回首页</button>
          <div class="guide-backbar-meta">
            ${guide.lastUpdated ? `<span>更新：${esc(guide.lastUpdated)}</span>` : ""}
            <a class="guide-jump-plan" href="#sec-itinerary">📅 路线与行程</a>
          </div>
        </div>
        ${
          state.citySubdomain
            ? `<div class="city-subdomain-banner">
                <span>🌐 你正在访问热门城市直达域名 <strong>https://${esc(state.citySubdomain)}</strong></span>
                <a class="wiki-link" style="margin:0;" href="https://yuyouji.app/" target="_self">浏览「瑜游记」全部 32 城 →</a>
              </div>`
            : ""
        }
        <!-- Hero -->
        <section class="guide-hero">
          ${
            heroImg
              ? `<img class="guide-hero-img lightbox-trigger" src="${esc(heroImg)}" alt="${esc(guide.name)}" data-caption="${esc(guide.name)} · ${esc(guide.hero?.imageLabel || guide.subtitle)}" />`
              : ""
          }
          <div class="guide-hero-scrim"></div>
          <div class="guide-hero-body">
            <div class="hero-top-row">
              <span class="hero-badge">${esc(guide.region)} · ${esc(guide.hero?.badge || guide.province)}</span>
              <div class="hero-actions">
                <button class="hero-action-pill ${isSaved ? "saved" : ""}" id="toggleBookmarkBtn">
                  ${isSaved ? "★ 已收藏本城" : "☆ 收藏本城"}
                </button>
              </div>
            </div>
            <div class="hero-title-row">
              <h1>${esc(guide.name)}</h1>
              ${guide.englishName ? `<span class="hero-en">${esc(guide.englishName)}</span>` : ""}
            </div>
            <p class="hero-subtitle">${esc(guide.subtitle || "")}</p>
            ${guide.hero?.quote ? `<blockquote class="hero-quote">${esc(guide.hero.quote)}</blockquote>` : ""}
            <div class="hero-bottom-meta">
              <div class="tag-list">
                ${(guide.hero?.tags || []).slice(0, 6).map((t) => `<span class="tag-pill"># ${esc(t)}</span>`).join("")}
              </div>
              <span class="hero-credit">${esc(guide.hero?.imageLabel || "")}</span>
            </div>
          </div>
        </section>

        <a class="walks-link" href="${WALKS_URL}">
          <svg width="44" height="26" viewBox="0 0 44 26" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="29" cy="6" r="4" fill="var(--gold)" stroke="none"/>
            <path d="M2 19 14 5l10 11 6-5 12 9M9 19l9-9M6 23h17m5 0h8"/>
          </svg>
          <strong>山海日行</strong>
          <span class="hide-sm">老街故事与沿途小店</span>
          <span class="walks-action">看步行路线</span>
        </a>

        <!-- Live Telemetry Strip: Weather + FX -->
        <section class="live-telemetry-grid ${needsFx ? "" : "single"}" aria-label="实时天气与汇率">
          <div class="telemetry-card" id="weatherCard">
            <div class="telemetry-head">
              <span>🌤️ ${esc(guide.name)}实时天气与未来 5 日预报</span>
              <span>实时气象</span>
            </div>
            <div id="weatherCardBody" style="font-size:13px;color:var(--ink-muted);">正在拉取实时天气与穿衣建议…</div>
          </div>

          ${
            needsFx
              ? `
            <div class="telemetry-card" id="fxCard">
              <div class="telemetry-head">
                <span>💱 实时汇率与快速换算（${esc(geo.currencyCode)} ⇄ CNY）</span>
                <span id="fxProviderLabel">实时牌价</span>
              </div>
              <div id="fxCardBody" style="font-size:13px;color:var(--ink-muted);">正在同步今日实时汇率…</div>
            </div>`
              : ""
          }
        </section>

        ${stageCardHtml}

        <!-- Quick Facts (Scannable Lead + Fold) -->
        <section class="quick-facts-grid" aria-label="行前速览">
          ${factDefs.map(([icon, label, val]) => renderQuickFactCard(icon, label, val)).join("")}
        </section>

        <!-- Sticky Chapter TOC -->
        <nav class="chapter-toc" aria-label="页内章节目录">
          <a class="toc-link active" href="#sec-overview">城市印象</a>
          <a class="toc-link" href="#sec-history">人文历史</a>
          <a class="toc-link" href="#sec-landmarks">核心打卡点 (${allLandmarks.length})</a>
          <a class="toc-link" href="#sec-foods">地道美食 (${foodItems.length})</a>
          <a class="toc-link" href="#sec-itinerary">🗺️ 路线动线</a>
          <a class="toc-link" href="#sec-tips">行前避坑 (${tipItems.length})</a>
          <a class="toc-link" href="#sec-reviews">真实游客评价 (<span id="tocReviewCount">${(guide.reviews?.items || []).length}</span>)</a>
          <a class="toc-link" href="#sec-live-gallery">更多实景图集</a>
        </nav>

        <!-- 1. Overview + Live Wiki -->
        <section class="guide-section" id="sec-overview">
          <div class="section-header">
            <div>
              <div class="section-kicker">01 · OVERVIEW</div>
              <h2>城市印象与百科速读</h2>
            </div>
          </div>
          <div class="overview-grid">
            <div class="editorial-prose">
              <p class="prose-lead">${esc(overviewLead)}</p>
              ${
                overviewRest
                  ? `<p class="prose-rest${overviewNeedsFold ? " is-clamped" : ""}" id="overviewRestText">${esc(overviewRest)}</p>
                     ${overviewNeedsFold ? `<button type="button" class="inline-expand-btn" data-expand-target="overviewRestText">展开全文 ▾</button>` : ""}`
                  : ""
              }
            </div>
            <div class="wiki-live-card" id="wikiLiveCard">
              <div class="wiki-live-head">
                <span>🌐 维基百科实时档案</span>
                <span>百科档案</span>
              </div>
              <div class="wiki-live-body" id="wikiLiveBody">正在从中文维基百科加载实时摘要…</div>
            </div>
          </div>
        </section>

        <!-- 2. History & Culture (Neighborhoods first, long Timeline & Themes folded) -->
        <section class="guide-section" id="sec-history">
          <div class="section-header">
            <div>
              <div class="section-kicker">02 · HISTORY &amp; CULTURE</div>
              <h2>人文历史与城市密码</h2>
            </div>
          </div>

          ${
            historyLead
              ? `<div class="history-lead">
                   <p class="${historyLeadNeedsFold ? "is-clamped-3" : ""}" id="historyLeadText">${esc(historyLead)}</p>
                   ${historyLeadNeedsFold ? `<button type="button" class="inline-expand-btn" data-expand-target="historyLeadText">展开全文 ▾</button>` : ""}
                 </div>`
              : ""
          }

          ${
            nbItems.length
              ? `
            <h3 class="sub-heading">🧭 必懂片区格局（选住宿/逛城先看这）</h3>
            <div class="neighborhood-grid">
              ${nbItems
                .map(
                  (nb) => `
                <div class="neighborhood-card compact-toggle" role="button" tabindex="0">
                  <h4>${esc(nb.name)}</h4>
                  <div class="neighborhood-vibe">${esc(nb.vibe)}</div>
                  <p class="nb-desc is-clamped">${esc(nb.highlights)}</p>
                </div>`
                )
                .join("")}
            </div>`
              : ""
          }

          <div class="editorial-folds-group">
            ${
              timelineItems.length
                ? `
              <details class="editorial-fold">
                <summary>
                  <span class="fold-title">⏳ 历史脉络时间轴（${timelineItems.length} 个历史节点）</span>
                  <span class="fold-meta">展开 ▾</span>
                </summary>
                <div class="fold-preview-chips">
                  ${timelineItems.slice(0, 4).map((t) => `<span>${esc(t.period)}</span>`).join("")}
                </div>
                <div class="fold-body">
                  <div class="timeline">
                    ${timelineItems
                      .map(
                        (t) => `
                      <div class="timeline-item">
                        <div class="timeline-period">${esc(t.period)}</div>
                        <h4 class="timeline-title">${esc(t.title)}</h4>
                        <p class="timeline-detail">${esc(t.detail)}</p>
                      </div>`
                      )
                      .join("")}
                  </div>
                </div>
              </details>`
                : ""
            }

            ${
              themeItems.length
                ? `
              <details class="editorial-fold">
                <summary>
                  <span class="fold-title">🏮 读懂当地的文化符号（${themeItems.length} 个深度专题）</span>
                  <span class="fold-meta">展开图文 ▾</span>
                </summary>
                <div class="fold-preview-chips">
                  ${themeItems.slice(0, 4).map((th) => `<span>${esc(th.title)}</span>`).join("")}
                </div>
                <div class="fold-body">
                  <div class="themes-grid">
                    ${themeItems
                      .map((th) => {
                        const img = safeUrl(th.image);
                        return `
                        <div class="theme-card">
                          ${
                            img
                              ? `<img class="theme-card-img lightbox-trigger" loading="lazy" decoding="async" src="${esc(img)}" alt="${esc(th.title)}" data-caption="${esc(th.title)}" />`
                              : ""
                          }
                          <div class="theme-card-body">
                            <h4>${esc(th.title)}</h4>
                            <p>${esc(th.description)}</p>
                            ${
                              th.whereToFeel
                                ? `<div class="where-box"><strong>沉浸体验地：</strong>${esc(th.whereToFeel)}</div>`
                                : ""
                            }
                          </div>
                        </div>`;
                      })
                      .join("")}
                  </div>
                </div>
              </details>`
                : ""
            }
          </div>
        </section>

        <!-- 3. Landmarks (Scannable Cards + Initial-6 Pagination) -->
        <section class="guide-section" id="sec-landmarks">
          <div class="section-header">
            <div>
              <div class="section-kicker">03 · LANDMARKS &amp; PHOTO SPOTS</div>
              <h2>核心打卡点与拍照机位</h2>
            </div>
          </div>

          ${
            guide.status !== "completed" && guide.landmarks?.stageNote
              ? `<div class="stage-notice"><span>✍️</span><span>${esc(guide.landmarks.stageNote)}</span></div>`
              : ""
          }

          ${
            lmCategories.length > 2
              ? `
            <div class="filter-row" id="landmarkCategoryRow">
              ${lmCategories
                .map(
                  (cat) =>
                    `<button class="filter-pill ${state.landmarkCategory === cat ? "active" : ""}" data-lm-cat="${esc(cat)}">${esc(cat)}</button>`
                )
                .join("")}
            </div>`
              : ""
          }

          <div class="cards-grid" id="landmarksGrid">
            ${visibleLandmarks
              .map((spot, idx) => {
                const img = safeUrl(spot.image);
                const isExtra = idx >= 6;
                const desc = String(spot.description || "");
                const mk = window.TravelInteractive?.getSpotMarks()[`${guide.id}::${spot.name}`] || "";
                const lbl = mk === "been" ? "✅ 已打卡" : mk === "want" ? "⭐ 已想去" : "☆ 想去";
                return `
                <div class="place-card"${isExtra ? " hidden data-extra-landmark" : ""}>
                  <div class="place-media">
                    ${
                      img
                        ? `<img class="lightbox-trigger" loading="lazy" decoding="async" src="${esc(img)}" alt="${esc(spot.name)}" data-caption="${esc(spot.name)} · ${esc(spot.district || "")}" />`
                        : ""
                    }
                    <span class="media-badge-tl">${esc(spot.category || "景点")}</span>
                    ${spot.rating ? `<span class="media-badge-tr">★ ${esc(spot.rating)}</span>` : ""}
                  </div>
                  <div class="place-body">
                    <div class="place-head">
                      <h3>${esc(spot.name)}</h3>
                      <div class="place-sub">📍 ${esc(spot.district || "")} · 建议 ${esc(spot.recommendedDuration || "1-2小时")}</div>
                      <span class="ticket-pill">🎫 ${esc(shortTicket(spot.ticketInfo))}</span>
                    </div>
                    <p class="place-desc line-clamp-2">${esc(desc)}</p>
                    <details class="card-detail-fold">
                      <summary>📷 机位 · 门票预约与平台直达</summary>
                      <div class="card-detail-body">
                        ${desc.length > 55 ? `<p class="card-full-desc">${esc(desc)}</p>` : ""}
                        <div class="meta-kv-list">
                          <div><strong>门票：</strong>${esc(spot.ticketInfo || "详见现场")}</div>
                          <div><strong>最佳时段：</strong>${esc(spot.bestTime || "全天皆宜")}</div>
                        </div>
                        ${
                          spot.photoSpot
                            ? `<div class="photo-spot-box"><strong>📷 出片机位：</strong>${esc(spot.photoSpot)}</div>`
                            : ""
                        }
                        <div class="amap-slot-target" id="amap-landmark-${idx}"></div>
                        ${buildPlatformLinksHtml(guide.name, spot.name, guide.region, false)}
                      </div>
                    </details>
                    <div class="card-interactive-bar">
                      <button class="btn ${mk ? "primary" : "ghost"} btn-xs" data-spot-mark="${esc(spot.name)}">${lbl}</button>
                      <button class="btn ghost btn-xs" data-add-plan-place="${esc(spot.name)}" data-add-plan-note="${esc(spot.district || "")} · ${esc(spot.recommendedDuration || "")}">📅 + 进行程</button>
                    </div>
                  </div>
                </div>`;
              })
              .join("")}
          </div>
          ${
            visibleLandmarks.length > 6
              ? `<div class="grid-expand-row">
                   <button type="button" class="btn ghost btn-sm" id="toggleExtraLandmarksBtn">展开其余 ${visibleLandmarks.length - 6} 处精选打卡点 ▾</button>
                 </div>`
              : ""
          }
        </section>

        <!-- 4. Foods (Scannable Cards + Initial-6 Pagination) -->
        <section class="guide-section" id="sec-foods">
          <div class="section-header">
            <div>
              <div class="section-kicker">04 · LOCAL GASTRONOMY</div>
              <h2>地道美食与口碑老店</h2>
            </div>
          </div>

          ${
            guide.status !== "completed" && guide.foods?.stageNote
              ? `<div class="stage-notice"><span>🍜</span><span>${esc(guide.foods.stageNote)}</span></div>`
              : ""
          }

          <div class="cards-grid" id="foodsGrid">
            ${foodItems
              .map((food, idx) => {
                const img = safeUrl(food.image);
                const isExtra = idx >= 6;
                const desc = String(food.description || "");
                const mk = window.TravelInteractive?.getFoodMarks()[`${guide.id}::${food.name}`] || "";
                const lbl = mk === "eaten" ? "✅ 已吃过" : mk === "want" ? "⭐ 想吃" : "☆ 想吃";
                return `
                <div class="place-card"${isExtra ? " hidden data-extra-food" : ""}>
                  <div class="place-media">
                    ${
                      img
                        ? `<img class="lightbox-trigger" loading="lazy" decoding="async" src="${esc(img)}" alt="${esc(food.name)}" data-caption="${esc(food.name)} · ${esc(food.type || "")}" />`
                        : ""
                    }
                    <span class="media-badge-tl">${esc(food.type || "美食")}</span>
                    ${food.avgPrice ? `<span class="media-badge-tr">${esc(food.avgPrice)}</span>` : ""}
                  </div>
                  <div class="place-body">
                    <div class="place-head">
                      <h3>${esc(food.name)}</h3>
                      <div class="place-sub">📍 ${esc(food.district || "")}</div>
                    </div>
                    <div class="dish-tags">
                      ${(food.mustOrder || []).slice(0, 3).map((d) => `<span class="dish-tag">必点 · ${esc(d)}</span>`).join("")}
                    </div>
                    <p class="place-desc line-clamp-2">${esc(desc)}</p>
                    <details class="card-detail-fold">
                      <summary>💡 口碑 · 点单贴士与平台直达</summary>
                      <div class="card-detail-body">
                        ${desc.length > 55 ? `<p class="card-full-desc">${esc(desc)}</p>` : ""}
                        ${
                          food.localVerdict
                            ? `<div class="verdict-box"><strong>真实口碑：</strong>${esc(food.localVerdict)}</div>`
                            : ""
                        }
                        ${food.tip ? `<div class="tip-inline">💡 ${esc(food.tip)}</div>` : ""}
                        <div class="amap-slot-target" id="amap-food-${idx}"></div>
                        ${buildPlatformLinksHtml(guide.name, food.name, guide.region, true)}
                      </div>
                    </details>
                    <div class="card-interactive-bar">
                      <button class="btn ${mk ? "primary" : "ghost"} btn-xs" data-food-mark="${esc(food.name)}">${lbl}</button>
                      <button class="btn ghost btn-xs" data-add-plan-place="${esc(food.name)}" data-add-plan-note="${esc(food.avgPrice || "")} · 必点：${esc((food.mustOrder || []).slice(0, 2).join("、"))}">📅 + 进行程</button>
                    </div>
                  </div>
                </div>`;
              })
              .join("")}
          </div>
          ${
            foodItems.length > 6
              ? `<div class="grid-expand-row">
                   <button type="button" class="btn ghost btn-sm" id="toggleExtraFoodsBtn">展开其余 ${foodItems.length - 6} 家地道老店 ▾</button>
                 </div>`
              : ""
          }
        </section>

        <!-- 5. Itineraries + Interactive Route Map Explorer -->
        <section class="guide-section" id="sec-itinerary">
          <div class="section-header">
            <div>
              <div class="section-kicker">05 · INTERACTIVE ROUTE MAP &amp; ITINERARIES</div>
              <h2>推荐漫游路线与动线地图</h2>
            </div>
          </div>

          ${
            guide.status !== "completed" && guide.itineraries?.stageNote
              ? `<div class="stage-notice"><span>🧭</span><span>${esc(guide.itineraries.stageNote)}</span></div>`
              : ""
          }

          <div id="routeExplorerMount"></div>
        </section>

        <!-- 6. Practical Tips (Compact Accordion) -->
        <section class="guide-section" id="sec-tips">
          <div class="section-header">
            <div>
              <div class="section-kicker">06 · PRACTICAL TIPS</div>
              <h2>行前准备与高频避坑</h2>
            </div>
            ${
              tipItems.length
                ? `<button type="button" class="btn ghost btn-xs" id="toggleAllTipsBtn">全部展开</button>`
                : ""
            }
          </div>
          <div class="tips-accordion-grid" id="tipsAccordionGrid">
            ${tipItems
              .map(
                (tip) => `
              <details class="tip-fold">
                <summary>
                  <span class="tip-category">${esc(tip.category || "贴士")}</span>
                  <span class="tip-fold-title">${esc(tip.title)}</span>
                </summary>
                <div class="tip-fold-body">${esc(tip.detail)}</div>
              </details>`
              )
              .join("")}
          </div>
        </section>

        <!-- 7. Real Multi-Platform Reviews -->
        <section class="guide-section" id="sec-reviews">
          <div class="section-header">
            <div>
              <div class="section-kicker">07 · TRAVELER REVIEWS</div>
              <h2>多平台真实游客评价与口碑</h2>
            </div>
          </div>

          ${
            guide.status !== "completed" && guide.reviews?.stageNote
              ? `<div class="stage-notice"><span>💬</span><span>${esc(guide.reviews.stageNote)}</span></div>`
              : ""
          }

          <div class="live-reviews-bar" id="liveReviewsBar">
            <span id="liveReviewsStatus">汇集多平台真实出行口碑与本地食客反馈 · 欢迎写下你的实地体验。</span>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button class="btn primary btn-xs" id="toggleComposerBtn">✍️ 写我的实测点评</button>
            </div>
          </div>

          <form class="user-review-composer" id="userReviewComposer" hidden>
            <div class="composer-grid">
              <input type="text" id="urevTarget" class="api-input" style="margin:0;" list="urevTargetList" placeholder="选择或输入你评价的景点 / 餐厅名称" required />
              <datalist id="urevTargetList">
                ${allLandmarks.map((x) => `<option value="${esc(x.name)}"></option>`).join("")}
                ${foodItems.map((x) => `<option value="${esc(x.name)}"></option>`).join("")}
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

          <details class="editorial-fold notes-fold"${savedNote ? " open" : ""}>
            <summary>
              <span class="fold-title">📝 我的「${esc(guide.name)}」私人出行笔记${savedNote ? "（已记录）" : "（点击展开记录）"}</span>
              <span class="fold-meta">${savedNote ? "收起 ▴" : "展开 ▾"}</span>
            </summary>
            <div class="fold-body">
              <p class="notes-fold-desc">可记录你想去的店铺、机票酒店备忘或自己收藏的小红书/点评帖子（自动保存在本机浏览器）。</p>
              <textarea class="notes-textarea" id="cityNoteInput" placeholder="例如：必去大馆看展、记得预约士丹顿街唐楼体验馆、买八达通…">${esc(savedNote)}</textarea>
              <div class="notes-actions">
                <span style="font-size:12px;color:var(--ink-muted);">本地存储，不依赖网络</span>
                <button class="btn primary" id="saveCityNoteBtn">保存笔记</button>
              </div>
            </div>
          </details>
        </section>

        <!-- 8. Extended City Photo Gallery (Lazy-loaded on expand) -->
        <section class="guide-section" id="sec-live-gallery">
          <div class="section-header">
            <div>
              <div class="section-kicker">08 · EXTENDED PHOTO GALLERY</div>
              <h2>更多城市实景图集</h2>
            </div>
          </div>

          <details class="editorial-fold" id="liveGalleryFold">
            <summary>
              <span class="fold-title">📸 更多「${esc(guide.name)}」实景摄影图集（点击按需加载）</span>
              <span class="fold-meta">节省流量 · 展开加载</span>
            </summary>
            <div class="fold-body">
              <div class="live-toolbar">
                <div class="live-status-text" id="liveGalleryStatus">展开后自动同步「${esc(guide.name)}」更多城市实景照片…</div>
                <div style="display:flex;gap:8px;flex-wrap:wrap;">
                  <button type="button" class="btn ghost btn-sm" id="refreshLiveBtn">🔄 换一批实景</button>
                </div>
              </div>
              <div class="live-gallery-grid" id="liveGalleryGrid"></div>
            </div>
          </details>
        </section>
      </article>
    `;

    renderReviewsGrid(guide);

    document.getElementById("backToHomeBtn")?.addEventListener("click", () => navigateToSubsite("home"));
    document.getElementById("toggleBookmarkBtn")?.addEventListener("click", () => toggleBookmark(guide.id));
    document.getElementById("saveCityNoteBtn")?.addEventListener("click", () => {
      const val = document.getElementById("cityNoteInput").value;
      saveCityNote(guide.id, val);
    });
    document.getElementById("refreshLiveBtn")?.addEventListener("click", () => hydrateLiveGallery(guide));

    // Inline expand buttons (Overview & History Lead)
    main.querySelectorAll("[data-expand-target]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const target = document.getElementById(btn.dataset.expandTarget);
        if (!target) return;
        const expanded = btn.dataset.expanded === "1";
        if (target.id === "historyLeadText") target.classList.toggle("is-clamped-3", expanded);
        else target.classList.toggle("is-clamped", expanded);
        btn.dataset.expanded = expanded ? "0" : "1";
        btn.textContent = expanded ? "展开全文 ▾" : "收起全文 ▴";
      })
    );

    // Compact neighborhood card expand toggle
    main.querySelectorAll(".neighborhood-card.compact-toggle").forEach((card) => {
      const toggle = () => card.querySelector(".nb-desc")?.classList.toggle("is-clamped");
      card.addEventListener("click", toggle);
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          toggle();
        }
      });
    });

    // Expand extra landmarks / foods
    const lmToggleBtn = document.getElementById("toggleExtraLandmarksBtn");
    lmToggleBtn?.addEventListener("click", () => {
      const expanded = lmToggleBtn.dataset.expanded === "1";
      main.querySelectorAll("[data-extra-landmark]").forEach((el) => {
        el.hidden = expanded;
      });
      lmToggleBtn.dataset.expanded = expanded ? "0" : "1";
      lmToggleBtn.textContent = expanded
        ? `展开其余 ${visibleLandmarks.length - 6} 处精选打卡点 ▾`
        : "收起其余打卡点 ▴";
    });

    const foodToggleBtn = document.getElementById("toggleExtraFoodsBtn");
    foodToggleBtn?.addEventListener("click", () => {
      const expanded = foodToggleBtn.dataset.expanded === "1";
      main.querySelectorAll("[data-extra-food]").forEach((el) => {
        el.hidden = expanded;
      });
      foodToggleBtn.dataset.expanded = expanded ? "0" : "1";
      foodToggleBtn.textContent = expanded
        ? `展开其余 ${foodItems.length - 6} 家地道老店 ▾`
        : "收起其余老店 ▴";
    });

    // Expand/collapse all tips
    const tipsToggleBtn = document.getElementById("toggleAllTipsBtn");
    tipsToggleBtn?.addEventListener("click", () => {
      const folds = main.querySelectorAll("#tipsAccordionGrid .tip-fold");
      const allOpen = Array.from(folds).every((d) => d.open);
      folds.forEach((d) => {
        d.open = !allOpen;
      });
      tipsToggleBtn.textContent = allOpen ? "全部展开" : "全部收起";
    });

    document.getElementById("landmarkCategoryRow")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-lm-cat]");
      if (!btn) return;
      state.landmarkCategory = btn.dataset.lmCat;
      renderGuideView(guide.id);
    });

    document.getElementById("reviewPlatformRow")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-rev-platform]");
      if (!btn) return;
      state.reviewPlatform = btn.dataset.revPlatform;
      renderReviewsGrid(guide);
    });

    // Interactive spot/food checkmarks, quick-add to planner & user review composer
    main.querySelectorAll("[data-spot-mark]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const next = window.TravelInteractive?.toggleSpotMark(guide.id, btn.dataset.spotMark);
        btn.textContent = next === "been" ? "✅ 已打卡" : next === "want" ? "⭐ 已想去" : "☆ 想去";
        btn.className = `btn ${next ? "primary" : "ghost"} btn-xs`;
        showToast(next === "been" ? "✅ 已打卡该景点！" : next === "want" ? "⭐ 已加入想去清单" : "已取消标记");
      })
    );
    main.querySelectorAll("[data-food-mark]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const next = window.TravelInteractive?.toggleFoodMark(guide.id, btn.dataset.foodMark);
        btn.textContent = next === "eaten" ? "✅ 已吃过" : next === "want" ? "⭐ 想吃" : "☆ 想吃";
        btn.className = `btn ${next ? "primary" : "ghost"} btn-xs`;
        showToast(next === "eaten" ? "✅ 已打卡吃过（已同步至寻味站）！" : next === "want" ? "⭐ 已加入想吃清单" : "已取消标记");
      })
    );
    main.querySelectorAll("[data-add-plan-place]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const added = window.TravelInteractive?.quickAddToCityPlan(
          guide.id,
          btn.dataset.addPlanPlace,
          btn.dataset.addPlanNote,
          guides
        );
        showToast(added ? `📅 已加入「${guide.name}」Day 1 行程，点顶部「行程」即可编排！` : `「${btn.dataset.addPlanPlace}」已在你的 Day 1 行程中`);
      })
    );

    const composer = document.getElementById("userReviewComposer");
    document.getElementById("toggleComposerBtn")?.addEventListener("click", () => {
      if (composer) composer.hidden = !composer.hidden;
    });
    document.getElementById("cancelComposerBtn")?.addEventListener("click", () => {
      if (composer) composer.hidden = true;
    });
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
      showToast("✍️ 你的实测点评已发布到本页口碑区！");
    });

    cleanupGuideWidgets();
    const routeMount = document.getElementById("routeExplorerMount");
    if (routeMount && window.CityRouteMap) {
      activeRouteMapCtrl = window.CityRouteMap.mountRouteExplorer(routeMount, {
        guide,
        guides,
        cityGeo: geo,
        showToast,
      });
    }

    bindLightboxTriggers();
    hydrateLiveApis(guide, false);
  }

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
        <div>
          <strong>高德实时 POI：</strong>
          ${poi.rating ? `★ ${esc(poi.rating)} · ` : ""}
          ${poi.cost ? `人均 ¥${esc(poi.cost)} · ` : ""}
          ${poi.address ? esc(poi.address) : esc(poi.name)}
        </div>
        ${poi.openTime ? `<div style="margin-top:2px;opacity:.85;">营业：${esc(poi.openTime)}</div>` : ""}
        ${
          photos.length
            ? `<div class="amap-photo-row">
                ${photos
                  .map(
                    (u) =>
                      `<img class="lightbox-trigger" loading="lazy" decoding="async" src="${esc(safeUrl(u))}" alt="${esc(title)}高德实拍" data-caption="${esc(title)} · 高德地图商户实拍" onerror="this.remove()" />`
                  )
                  .join("")}
              </div>`
            : ""
        }
      </div>`;
    bindLightboxTriggers();
  }

  // Hydrate ALL Live APIs
  async function hydrateLiveApis(guide, forceRefresh) {
    const cfg = window.TravelApiConnectors.getConfig();
    if (forceRefresh) {
      window.TravelApiConnectors.saveConfig(cfg);
    }
    const pInfo = await window.TravelApiConnectors.detectProxy();
    const dest = manifest.destinations.find((d) => d.id === guide.id) || {};
    const geo = guide.geo || dest.geo || {};

    // 1. Live Weather (Open-Meteo, zero-key)
    const weatherBody = document.getElementById("weatherCardBody");
    if (weatherBody) {
      if (!cfg.enableWeather) {
        weatherBody.innerHTML = `<span style="color:var(--ink-muted);">天气展示已暂停，可在页脚「数据源诊断」中重新开启。</span>`;
      } else if (geo.lat != null && geo.lng != null) {
        const w = await window.TravelApiConnectors.fetchWeather(geo.lat, geo.lng);
        if (w && document.getElementById("weatherCardBody")) {
          document.getElementById("weatherCardBody").innerHTML = `
            <div class="weather-now-row">
              <div class="weather-main">
                <span class="weather-icon-lg">${esc(w.current.icon)}</span>
                <div>
                  <div class="weather-temp-lg">${esc(w.current.temp)}<small style="font-family:var(--font-sans);font-size:20px;font-weight:600;margin-left:2px;">°C</small></div>
                  <div class="weather-sub">${esc(w.current.label)} · 体感 ${esc(w.current.feelsLike)}°C · 湿度 ${esc(w.current.humidity ?? "-")}% · 风速 ${esc(w.current.windKmh ?? "-")} km/h</div>
                  ${
                    w.airQuality
                      ? `<div class="aqi-pill-row">
                          <span class="aqi-pill">🍃 AQI ${esc(w.airQuality.aqi)}（${esc(w.airQuality.level)}）</span>
                          ${w.airQuality.pm25 != null ? `<span class="aqi-pill">PM2.5 ${esc(w.airQuality.pm25)}</span>` : ""}
                          ${w.airQuality.uv != null ? `<span class="aqi-pill">☀️ 紫外线 UV ${esc(w.airQuality.uv)}</span>` : ""}
                        </div>`
                      : ""
                  }
                </div>
              </div>
            </div>
            <div class="weather-advice">🧥 <strong>穿衣与出行建议：</strong>${esc(w.advice)}</div>
            <div class="forecast-strip">
              ${(w.daily || [])
                .map(
                  (d, idx) => `
                <div class="forecast-day">
                  <div>${esc(shortDayLabel(d.date, idx))}</div>
                  <div class="f-icon">${esc(d.icon)}</div>
                  <div class="f-temp">${esc(d.tMin)}°~${esc(d.tMax)}°</div>
                  <div class="f-rain">雨 ${esc(d.precipProb)}%</div>
                </div>`
                )
                .join("")}
            </div>
          `;
        } else if (document.getElementById("weatherCardBody")) {
          document.getElementById("weatherCardBody").innerHTML =
            `<span style="color:var(--ink-muted);">当前处于离线或受限网络，暂未获取到实时天气；离线不影响攻略正文浏览。</span>`;
        }
      }
    }

    // 2. Live FX Rate & Converter (HKD / MOP <-> CNY, zero-key)
    const fxBody = document.getElementById("fxCardBody");
    if (fxBody && geo.currencyCode && geo.currencyCode !== "CNY") {
      if (!cfg.enableFx) {
        fxBody.innerHTML = `<span style="color:var(--ink-muted);">汇率展示已暂停，可在页脚「数据源诊断」中重新开启。</span>`;
      } else {
        const fx = await window.TravelApiConnectors.fetchFxRate(geo.currencyCode, "CNY");
        if (fx && document.getElementById("fxCardBody")) {
          const prov = document.getElementById("fxProviderLabel");
          if (prov) prov.textContent = (fx.provider || "实时牌价").replace(/\s*\(免\s*Key\)/gi, "");
          document.getElementById("fxCardBody").innerHTML = `
            <div class="fx-rate-line">1 ${esc(fx.base)} ≈ ¥${esc(fx.rate)} CNY</div>
            <div class="fx-inverse">¥100 人民币 ≈ ${(100 * fx.inverseRate).toFixed(1)} ${esc(fx.base)}</div>
            <div class="fx-calc-row">
              <div class="fx-input-group">
                <span>${esc(fx.base)}</span>
                <input type="number" id="fxInputBase" value="100" min="0" step="10" aria-label="${esc(fx.base)}金额" />
              </div>
              <span style="color:var(--ink-muted);font-weight:700;">⇄</span>
              <div class="fx-input-group">
                <span>CNY</span>
                <input type="number" id="fxInputCny" value="${(100 * fx.rate).toFixed(2)}" min="0" step="10" aria-label="人民币金额" />
              </div>
            </div>
            <div class="fx-presets">
              <button class="fx-preset-btn" data-fx-val="50">50 ${esc(fx.base)}</button>
              <button class="fx-preset-btn" data-fx-val="100">100 ${esc(fx.base)}</button>
              <button class="fx-preset-btn" data-fx-val="300">300 ${esc(fx.base)}</button>
              <button class="fx-preset-btn" data-fx-val="1000">1000 ${esc(fx.base)}</button>
            </div>
          `;
          const inpBase = document.getElementById("fxInputBase");
          const inpCny = document.getElementById("fxInputCny");
          inpBase?.addEventListener("input", () => {
            const v = parseFloat(inpBase.value);
            inpCny.value = isNaN(v) ? "" : (v * fx.rate).toFixed(2);
          });
          inpCny?.addEventListener("input", () => {
            const v = parseFloat(inpCny.value);
            inpBase.value = isNaN(v) ? "" : (v * fx.inverseRate).toFixed(2);
          });
          document.getElementById("fxCardBody")?.querySelectorAll("[data-fx-val]").forEach((btn) => {
            btn.addEventListener("click", () => {
              const v = parseFloat(btn.dataset.fxVal);
              inpBase.value = v;
              inpCny.value = (v * fx.rate).toFixed(2);
            });
          });
        } else if (document.getElementById("fxCardBody")) {
          document.getElementById("fxCardBody").innerHTML =
            `<span style="color:var(--ink-muted);">暂未连接到实时汇率接口（联网后自动刷新）。</span>`;
        }
      }
    }

    // 3. Wikipedia Summary (zero-key)
    const wikiBody = document.getElementById("wikiLiveBody");
    if (wikiBody) {
      if (!cfg.enableWiki) {
        wikiBody.innerHTML = `<span style="color:var(--ink-muted);">百科展示已暂停，可在页脚「数据源诊断」中重新开启。</span>`;
      } else {
        const wiki = await window.TravelApiConnectors.fetchWikiSummary(guide.wikiQueries?.cityTitle || guide.name);
        if (wiki && document.getElementById("wikiLiveBody")) {
          const localFb = safeUrl(guide.landmarks?.items?.[0]?.image || guide.hero?.image);
          const thumbSrc = safeUrl(wiki.thumbnail) || localFb;
          document.getElementById("wikiLiveBody").innerHTML = `
            ${
              thumbSrc
                ? `<img class="wiki-live-thumb lightbox-trigger" loading="lazy" decoding="async" referrerpolicy="no-referrer" src="${esc(thumbSrc)}" data-fb="${esc(localFb)}" alt="${esc(wiki.title)}" data-caption="${esc(wiki.title)}（来源：中文维基百科 / 实景档案）" onerror="if(this.dataset.fb && this.src.indexOf(this.dataset.fb)===-1){this.src=this.dataset.fb;this.dataset.fb='';}else{this.remove();}" />`
                : ""
            }
            <div>${esc(wiki.extract.slice(0, 110))}${wiki.extract.length > 110 ? "…" : ""}</div>
            <a class="wiki-link" href="${esc(safeUrl(wiki.pageUrl))}" target="_blank" rel="noopener noreferrer">阅读完整维基百科词条 →</a>
          `;
          bindLightboxTriggers();
        } else if (document.getElementById("wikiLiveBody")) {
          document.getElementById("wikiLiveBody").innerHTML =
            `<span style="color:var(--ink-muted);">当前处于离线或受限网络，未连接到维基百科；本页所有深度人文与评价内容均可离线完整阅读。</span>`;
        }
      }
    }

    // 4. Live Reviews from Google Places & TripAdvisor (optional keys via local proxy)
    const liveRevStatus = document.getElementById("liveReviewsStatus");
    const extraLivePhotos = [];
    if (liveRevStatus) {
      const hasGoogle = window.TravelApiConnectors.hasProviderKey("googlePlacesKey");
      const hasTa = window.TravelApiConnectors.hasProviderKey("tripadvisorKey");

      if (!hasGoogle && !hasTa) {
        liveRevStatus.textContent =
          "汇集多平台真实出行口碑与本地食客反馈 · 欢迎点击右侧分享你的实测体验。";
      } else if (!pInfo.available) {
        liveRevStatus.textContent =
          "当前离线/静态模式，展示本站精选多平台口碑。";
      } else {
        liveRevStatus.textContent = "正在通过本地代理实时拉取 Google Places / TripAdvisor 游客点评…";
        const [gRes, tRes] = await Promise.all([
          window.TravelApiConnectors.fetchGooglePlacesLive(guide),
          window.TravelApiConnectors.fetchTripAdvisorLive(guide),
        ]);
        const merged = [...(gRes.reviews || []), ...(tRes.reviews || [])];
        extraLivePhotos.push(...(gRes.photos || []), ...(tRes.photos || []));
        state.extraLivePhotosByCity[guide.id] = extraLivePhotos;
        state.liveReviewsByCity[guide.id] = merged;
        renderReviewsGrid(guide);
        if (document.getElementById("liveReviewsStatus")) {
          document.getElementById("liveReviewsStatus").textContent = merged.length
            ? `✅ 已实时拉取 ${merged.length} 条原声游客点评并融合至下方列表`
            : "已连接实时评论接口，当前查询暂未返回新评论（请检查 Key 配额或网络）。";
        }
      }
    }

    // 5. Live Photo Gallery (lazy-loaded when fold opens)
    const galleryFold = document.getElementById("liveGalleryFold");
    if (galleryFold) {
      if (galleryFold.open || forceRefresh) {
        hydrateLiveGallery(guide);
      } else if (!galleryFold.dataset.lazyBound) {
        galleryFold.dataset.lazyBound = "1";
        galleryFold.addEventListener("toggle", () => {
          if (galleryFold.open && !galleryFold.dataset.loaded) {
            hydrateLiveGallery(guide);
          }
        });
      }
    }

    // 6. Optional Amap Live POI + Merchant Real Photos
    if (window.TravelApiConnectors.hasProviderKey("amapKey")) {
      const landmarks = guide.landmarks?.items || [];
      landmarks.forEach(async (spot, idx) => {
        if (!spot.amapKeyword) return;
        const poi = await window.TravelApiConnectors.fetchAmapPoi(spot.amapKeyword, spot.amapCity || guide.name);
        renderAmapSlot(document.getElementById(`amap-landmark-${idx}`), poi, spot.name);
      });

      const foods = guide.foods?.items || [];
      foods.forEach(async (food, idx) => {
        if (!food.amapKeyword) return;
        const poi = await window.TravelApiConnectors.fetchAmapPoi(food.amapKeyword, food.amapCity || guide.name);
        renderAmapSlot(document.getElementById(`amap-food-${idx}`), poi, food.name);
      });
    }
  }

  async function hydrateLiveGallery(guide) {
    const cfg = window.TravelApiConnectors.getConfig();
    const grid = document.getElementById("liveGalleryGrid");
    const statusEl = document.getElementById("liveGalleryStatus");
    const galleryFold = document.getElementById("liveGalleryFold");
    if (!grid || !statusEl) return;
    if (galleryFold) galleryFold.dataset.loaded = "1";

    const extraLivePhotos = state.extraLivePhotosByCity[guide.id] || [];
    const hasAnyPhotoSource =
      cfg.enableWiki ||
      window.TravelApiConnectors.hasProviderKey("unsplashKey") ||
      window.TravelApiConnectors.hasProviderKey("pexelsKey") ||
      extraLivePhotos.length > 0;

    if (!hasAnyPhotoSource) {
      statusEl.textContent = "实景图集已暂停。";
      grid.innerHTML = `<div class="empty-live-box" style="grid-column:1/-1;">实景图集已暂停，可在页脚「数据源诊断」中重新开启。</div>`;
      return;
    }

    statusEl.textContent = `正在同步「${guide.name}」更多城市实景照片…`;
    const { photos, errors } = await window.TravelApiConnectors.fetchDestinationGallery(guide);
    const allPhotos = [...extraLivePhotos, ...photos];
    if (!document.getElementById("liveGalleryGrid")) return;

    if (allPhotos.length) {
      const providers = [...new Set(allPhotos.map((p) => p.provider))].join(" + ");
      statusEl.textContent = `已实时同步 ${allPhotos.length} 张实景照片（数据源：${providers}）`;
      grid.innerHTML = allPhotos
        .map((p) => {
          const imgUrl = safeUrl(p.url);
          const srcUrl = safeUrl(p.sourceUrl);
          return `
            <div class="gallery-tile">
              <img class="lightbox-trigger" loading="lazy" decoding="async" referrerpolicy="no-referrer" src="${esc(imgUrl)}" alt="${esc(p.label)}" data-full="${esc(safeUrl(p.fullUrl) || imgUrl)}" data-caption="${esc(p.label)} · ${esc(p.credit)}" onerror="this.closest('.gallery-tile')?.remove()" />
              <div class="gallery-tile-meta">
                <div class="gallery-tile-title">${esc(p.label)}</div>
                <div class="gallery-tile-source">
                  <span>${esc(p.provider)}</span>
                  ${srcUrl ? `<a href="${esc(srcUrl)}" target="_blank" rel="noopener noreferrer">查看出处 ↗</a>` : ""}
                </div>
              </div>
            </div>`;
        })
        .join("");
      bindLightboxTriggers();
    } else {
      const localArchive = [
        ...(guide.landmarks?.items || []).map((x) => ({
          label: x.name,
          url: safeUrl(x.image),
          credit: x.photoCredit || "实景摄影档案",
          provider: "本地实景档案",
        })),
        ...(guide.foods?.items || []).map((x) => ({
          label: x.name,
          url: safeUrl(x.image),
          credit: x.photoCredit || "实景摄影档案",
          provider: "本地寻味实拍",
        })),
      ].filter((x) => x.url);
      if (localArchive.length) {
        statusEl.textContent = `当前已展示本站收录的 ${localArchive.length} 张真实高清实景档案（联网后自动混排更多在线实拍）`;
        grid.innerHTML = localArchive
          .map(
            (p) => `
            <div class="gallery-tile">
              <img class="lightbox-trigger" loading="lazy" decoding="async" src="${esc(p.url)}" alt="${esc(p.label)}" data-full="${esc(p.url)}" data-caption="${esc(p.label)} · ${esc(p.credit)}" />
              <div class="gallery-tile-meta">
                <div class="gallery-tile-title">${esc(p.label)}</div>
                <div class="gallery-tile-source"><span>${esc(p.provider)}</span></div>
              </div>
            </div>`
          )
          .join("");
        bindLightboxTriggers();
      } else {
        statusEl.textContent = errors[0] || "当前网络未获取到在线实景照片";
        grid.innerHTML = `
          <div class="empty-live-box" style="grid-column:1/-1;">
            未能连接至在线实景图接口（${esc(errors.join("；") || "可能处于离线或受限网络")}）。
          </div>`;
      }
    }
  }

  // Render View: Planned Destination Preview
  function renderPlannedPreview(dest) {
    const main = document.getElementById("mainContent");
    const isMulti = dest.mode === "multi-day";
    main.innerHTML = `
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
          <p style="margin:10px 0 0;color:var(--ink-muted);font-size:12.5px;">
            预计随近期更新陆续上线，敬请期待。
          </p>
        </div>

        <button class="btn primary" id="backToLatestBtn">阅读最新已上线攻略</button>
      </section>
    `;

    document.getElementById("backToLatestBtn")?.addEventListener("click", () => {
      const latest =
        manifest.destinations.find((d) => d.status === "in-progress") ||
        manifest.destinations.find((d) => d.status === "completed");
      if (latest) selectDestination(latest.id);
    });
  }

  // Render View: Overview & Changelog
  function renderOverviewView() {
    const main = document.getElementById("mainContent");
    const s = manifest.stats;
    const changelog = manifest.changelog || [];

    const byRegion = {};
    (manifest.regions || []).forEach((r) => (byRegion[r] = []));
    manifest.destinations.forEach((d) => {
      if (!byRegion[d.region]) byRegion[d.region] = [];
      byRegion[d.region].push(d);
    });

    main.innerHTML = `
      <section class="overview-hero">
        <h1>${esc(manifest.title || "山海行纪")}</h1>
        <p>${esc(manifest.strategy?.description || manifest.subtitle || "")}</p>
        <div class="stat-cards-row">
          <div class="stat-kpi">
            <div class="stat-kpi-num">${s.unlockedCount} / ${s.totalPlanned}</div>
            <div class="stat-kpi-label">已解锁目的地（已完成 ${s.completedCount} · 连载中 ${s.inProgressCount}）</div>
          </div>
          <div class="stat-kpi">
            <div class="stat-kpi-num">${s.totalLandmarks}</div>
            <div class="stat-kpi-label">累计精选打卡点与机位</div>
          </div>
          <div class="stat-kpi">
            <div class="stat-kpi-num">${s.totalFoods}</div>
            <div class="stat-kpi-label">累计收录地道美食老店</div>
          </div>
          <div class="stat-kpi">
            <div class="stat-kpi-num">${s.totalReviews}</div>
            <div class="stat-kpi-label">累计整理多平台真实口碑</div>
          </div>
        </div>
      </section>

      <div id="discoverStudioMount"></div>

      <section class="guide-section">
        <div class="section-header">
          <div>
            <div class="section-kicker">CHINA &amp; HK-MACAU ATLAS</div>
            <h2>中国大陆与港澳八大区域路线图</h2>
          </div>
        </div>
        <div class="region-matrix">
          ${Object.entries(byRegion)
            .map(([region, items]) => {
              const unlocked = items.filter((d) => d.status !== "planned").length;
              return `
              <div class="region-box">
                <div class="region-box-head">
                  <h3>${esc(region)}</h3>
                  <span style="font-size:12px;color:var(--ink-muted);">已收录 ${unlocked} / ${items.length}</span>
                </div>
                <div class="region-city-pills">
                  ${items
                    .map((d) => {
                      const cls = d.status === "completed" ? "completed" : d.status === "in-progress" ? "unlocked" : "";
                      const mark = d.status === "completed" ? "✓" : d.status === "in-progress" ? `${d.currentStage}/${d.totalStages}` : `#${d.order}`;
                      return `<button class="city-pill-btn ${cls}" data-jump-city="${esc(d.id)}"><span>${esc(d.name)}</span><span style="opacity:.75;font-size:11px;">${mark}</span></button>`;
                    })
                    .join("")}
                </div>
              </div>`;
            })
            .join("")}
        </div>
      </section>

      <section class="guide-section">
        <div class="section-header">
          <div>
            <div class="section-kicker">YUYOUJI.APP ECOSYSTEM</div>
            <h2>瑜游记 · 专题频道入口</h2>
          </div>
        </div>
        <div class="subdomain-matrix">
          <button class="subdomain-tile" data-nav-sub="map">
            <span class="subdomain-host">map.yuyouji.app</span>
            <strong>🗺️ 互动旅行地图 &amp; 足迹</strong>
            <span>全屏中国+港澳地图与足迹点亮统计</span>
          </button>
          <button class="subdomain-tile" data-nav-sub="food">
            <span class="subdomain-host">food.yuyouji.app</span>
            <strong>🍜 寻味美食图鉴</strong>
            <span>跨城老字号筛选与「想吃/已吃」打卡</span>
          </button>
          <button class="subdomain-tile" data-nav-sub="plan">
            <span class="subdomain-host">plan.yuyouji.app</span>
            <strong>📅 行程排期与预算台</strong>
            <span>多日排期、打包清单与多币种汇率预算</span>
          </button>
          <a class="subdomain-tile" href="${WALKS_URL}">
            <span class="subdomain-host">walks.yuyouji.app</span>
            <strong>山海日行 · 街区漫游</strong>
            <span>挑一条步行路线，逛老街、尝小吃</span>
          </a>
          <button class="subdomain-tile" data-jump-city="hong-kong">
            <span class="subdomain-host">hk.yuyouji.app</span>
            <strong>🇭🇰 香港直达专题</strong>
            <span>3/3 完结篇：人文历史、9 机位与 10 老店</span>
          </button>
          <button class="subdomain-tile" data-jump-city="xian">
            <span class="subdomain-host">xian.yuyouji.app</span>
            <strong>🏯 西安直达专题</strong>
            <span>3/3 完结篇：十三朝古都、10 地标与 10 老店</span>
          </button>
        </div>
      </section>

      <section class="guide-section">
        <div class="section-header">
          <div>
            <div class="section-kicker">RECENT UPDATES</div>
            <h2>近期内容更新日志</h2>
          </div>
          <span style="font-size:12.5px;color:var(--ink-muted);">最近更新：${esc(s.builtAt)}</span>
        </div>
        <div class="changelog-list" id="changelogList">
          ${changelog
            .map(
              (log, idx) => `
            <div class="changelog-item"${idx >= 5 ? " hidden data-extra-changelog" : ""}>
              <div class="changelog-top">
                <div>
                  <button class="changelog-city-btn" data-jump-city="${esc(log.cityId)}">${esc(log.cityName)}</button>
                  <span class="dest-region-tag" style="margin-left:6px;">${esc(log.region || "")}</span>
                  <span class="dest-status-badge in-progress" style="margin-left:6px;">${esc(log.stage || "")}</span>
                </div>
                <span class="changelog-date">${esc(log.date)}</span>
              </div>
              <p class="changelog-summary">${esc(log.summary)}</p>
              <div class="dish-tags">
                ${(log.addedSections || []).map((sec) => `<span class="dish-tag">+ ${esc(sec)}</span>`).join("")}
              </div>
            </div>`
            )
            .join("")}
        </div>
        ${
          changelog.length > 5
            ? `<div class="changelog-toggle-row">
                <button type="button" class="btn ghost btn-sm" id="toggleAllChangelogBtn">展开全部 ${changelog.length} 条更新记录</button>
              </div>`
            : ""
        }
      </section>
    `;

    const toggleLogBtn = document.getElementById("toggleAllChangelogBtn");
    toggleLogBtn?.addEventListener("click", () => {
      const extras = main.querySelectorAll("[data-extra-changelog]");
      const expanded = toggleLogBtn.dataset.expanded === "1";
      extras.forEach((el) => {
        el.hidden = expanded;
      });
      toggleLogBtn.dataset.expanded = expanded ? "0" : "1";
      toggleLogBtn.textContent = expanded ? `展开全部 ${changelog.length} 条更新记录` : "收起历史更新记录";
    });

    main.querySelectorAll("[data-jump-city]").forEach((btn) => {
      btn.addEventListener("click", () => selectDestination(btn.dataset.jumpCity));
    });
    main.querySelectorAll("[data-nav-sub]").forEach((btn) => {
      btn.addEventListener("click", () => navigateToSubsite(btn.dataset.navSub));
    });
    const studioMount = document.getElementById("discoverStudioMount");
    if (studioMount && window.TravelInteractive) {
      window.TravelInteractive.renderDiscoverWidgets(studioMount, {
        manifest,
        guides,
        onOpenGuide: (id) => selectDestination(id),
        showToast,
      });
    }
  }

  // Render View: Personal Bookmarks & Notes
  function renderBookmarksView() {
    const main = document.getElementById("mainContent");
    const bookmarks = getBookmarks();
    const notes = getNotesMap();
    const savedIds = [...new Set([...bookmarks, ...Object.keys(notes)])];

    if (!savedIds.length) {
      main.innerHTML = `
        <section class="planned-preview">
          <span class="planned-seal">我的旅行手账</span>
          <h1>还没有收藏城市或写下笔记</h1>
          <p class="tagline">在任意城市攻略页点击「收藏本城」，或在底部写下你的出行清单，这里会自动为你汇总。</p>
          <button class="btn primary" id="goExploreBtn">去浏览攻略</button>
        </section>
      `;
      document.getElementById("goExploreBtn")?.addEventListener("click", () => {
        state.view = "guide";
        renderCurrentView();
      });
      return;
    }

    main.innerHTML = `
      <section class="guide-section">
        <div class="section-header">
          <div>
            <div class="section-kicker">MY COLLECTION</div>
            <h2>我的收藏城市与出行笔记</h2>
          </div>
        </div>
        <div class="cards-grid">
          ${savedIds
            .map((id) => {
              const dest = manifest.destinations.find((d) => d.id === id);
              const g = guides[id];
              if (!dest) return "";
              const img = safeUrl(g?.hero?.image);
              return `
                <div class="place-card">
                  ${
                    img
                      ? `<div class="place-media"><img src="${esc(img)}" alt="${esc(dest.name)}" /><span class="media-badge-tl">${esc(dest.region)}</span></div>`
                      : ""
                  }
                  <div class="place-body">
                    <div class="place-head">
                      <h3>${esc(dest.name)} ${bookmarks.includes(id) ? "★" : ""}</h3>
                      <div class="place-sub">${esc(dest.tagline || "")}</div>
                    </div>
                    ${
                      notes[id]
                        ? `<div class="where-box"><strong>我的笔记：</strong>${esc(notes[id])}</div>`
                        : `<div class="tip-inline">暂未填写笔记</div>`
                    }
                    <button class="btn primary" data-jump-city="${esc(id)}" style="margin-top:auto;">打开攻略</button>
                  </div>
                </div>`;
            })
            .join("")}
        </div>
      </section>
    `;

    main.querySelectorAll("[data-jump-city]").forEach((btn) => {
      btn.addEventListener("click", () => selectDestination(btn.dataset.jumpCity));
    });
    main.querySelectorAll("[data-nav-sub]").forEach((btn) => {
      btn.addEventListener("click", () => navigateToSubsite(btn.dataset.navSub));
    });
    const studioMount = document.getElementById("discoverStudioMount");
    if (studioMount && window.TravelInteractive) {
      window.TravelInteractive.renderDiscoverWidgets(studioMount, {
        manifest,
        guides,
        onOpenGuide: (id) => selectDestination(id),
        showToast,
      });
    }
  }

  function renderCurrentView() {
    cleanupGuideWidgets();
    window.TravelSubapps?.cleanupMapEngines?.();
    updateTopbarNav();
    renderDestinationList();
    const main = document.getElementById("mainContent");
    const subCtx = {
      manifest,
      guides,
      onOpenGuide: (id) => selectDestination(id),
      openApiModal,
      showToast,
      bindLightboxTriggers,
    };

    if (state.view === "home") {
      document.title = "瑜游记 · 山海行纪 — 中国大陆与港澳实景旅游攻略";
      renderHomeView();
    } else if (state.view === "overview") {
      document.title = "全国路线图与更新日志 · 瑜游记";
      renderOverviewView();
    } else if (state.view === "bookmarks") {
      document.title = "我的收藏与笔记 · 瑜游记";
      renderBookmarksView();
    } else if (state.view === "map" && window.TravelSubapps) {
      document.title = "3D 卫星地球与旅行地图 · 瑜游记";
      window.TravelSubapps.renderMapSubapp(main, subCtx);
    } else if (state.view === "food" && window.TravelSubapps) {
      document.title = "跨城美食地图 · 瑜游记";
      window.TravelSubapps.renderFoodSubapp(main, subCtx);
    } else if (state.view === "plan" && window.TravelSubapps) {
      document.title = "行程与预算工坊 · 瑜游记";
      window.TravelSubapps.renderPlanSubapp(main, subCtx);
    } else if (state.view === "api" && window.TravelSubapps) {
      document.title = "开放数据 API · 瑜游记";
      window.TravelSubapps.renderApiSubapp(main, subCtx);
    } else {
      renderGuideView(state.selectedId);
    }
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function selectDestination(cityId) {
    state.selectedId = cityId;
    state.view = "guide";
    state.landmarkCategory = "全部";
    state.reviewPlatform = "全部";
    if (history.replaceState) {
      history.replaceState(null, "", `#${encodeURIComponent(cityId)}`);
    }
    closeMobileSidebar();
    renderCurrentView();
  }

  // Lightbox
  function bindLightboxTriggers() {
    const imgs = Array.from(document.querySelectorAll(".lightbox-trigger"));
    state.lightboxItems = imgs.map((img) => ({
      src: img.dataset.full || img.src,
      caption: img.dataset.caption || img.alt || "",
    }));
    imgs.forEach((img, idx) => {
      img.onclick = () => openLightbox(idx);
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

  // API Console Modal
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
    const latTxt = res.latencyMs ? ` · ${res.latencyMs}ms` : "";
    el.textContent = `${res.ok ? "✅" : "⚠️"} ${res.message}${latTxt}`;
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

    document.querySelectorAll(".ping-result").forEach((el) => {
      el.className = "ping-result";
      el.textContent = "";
    });

    document.getElementById("apiModal").hidden = false;

    const pInfo = await window.TravelApiConnectors.detectProxy(true);
    const banner = document.getElementById("proxyModeBanner");
    const syncBtn = document.getElementById("syncServerKeysBtn");
    if (pInfo.available) {
      const serverKeys = Object.entries(pInfo.configuredOnServer || {})
        .filter(([, v]) => v)
        .map(([k]) => k.replace("Key", ""));
      const isCloud = pInfo.mode === "cloud-serverless";
      banner.className = "proxy-banner connected";
      banner.innerHTML = isCloud
        ? `🟢 <strong>已连接 Cloudflare 全球边缘代理（${esc(pInfo.server || "Cloudflare Pages Functions")}）</strong>：无需本地脚本，所有第三方 API 均自动走云端无跨域转发。${
            serverKeys.length ? ` 云端环境变量已生效：<code>${esc(serverKeys.join(", "))}</code>` : ""
          }`
        : `🟢 <strong>本地代理已连接（${esc(pInfo.server || "scripts/server.py")}）</strong>：全平台 API 无跨域限制。${
            serverKeys.length ? ` 配置文件已加载密钥：<code>${esc(serverKeys.join(", "))}</code>` : ""
          }`;
      syncBtn.hidden = isCloud;
    } else {
      banner.className = "proxy-banner static";
      banner.innerHTML =
        "🟡 <strong>当前为离线/静态直连模式</strong>：天气、空气质量、汇率与高德/Unsplash/Pexels 均可直连；部署访问 <code>https://yuyouji.app</code> 或运行 <code>./start.sh</code> 可启用全部云端边缘无跨域接口。";
      syncBtn.hidden = true;
    }

    // Update per-provider live status badges
    const badgeMap = [
      ["amapKey", "badge-amapKey"],
      ["googlePlacesKey", "badge-googlePlacesKey"],
      ["tripadvisorKey", "badge-tripadvisorKey"],
    ];
    badgeMap.forEach(([keyName, elId]) => {
      const el = document.getElementById(elId);
      if (!el) return;
      const inServer = !!pInfo.configuredOnServer?.[keyName];
      const inLocal = !!(cfg[keyName] || "").trim();
      el.textContent = inServer ? "云端已生效" : inLocal ? "本机已配置" : "未配置";
      el.className = `provider-badge ${inServer || inLocal ? "" : "muted"}`;
    });
    const photoBadge = document.getElementById("badge-photoKeys");
    if (photoBadge) {
      const hasP =
        pInfo.configuredOnServer?.unsplashKey ||
        pInfo.configuredOnServer?.pexelsKey ||
        cfg.unsplashKey ||
        cfg.pexelsKey;
      photoBadge.textContent = hasP ? "已配置" : "可选";
      photoBadge.className = `provider-badge ${hasP ? "" : "muted"}`;
    }
  }

  function closeApiModal() {
    document.getElementById("apiModal").hidden = true;
  }

  function openInstallModal() {
    const nativeBox = document.getElementById("nativeInstallBox");
    if (nativeBox) nativeBox.hidden = !state.deferredInstallPrompt;
    document.getElementById("installModal").hidden = false;
  }

  function closeInstallModal() {
    document.getElementById("installModal").hidden = true;
  }

  function setupPwaSupport() {
    // Register Service Worker on http/https origins (skip on file:// to keep zero console warnings)
    if ("serviceWorker" in navigator && /^https?:$/i.test(window.location.protocol)) {
      window.addEventListener("load", () => {
        navigator.serviceWorker.register("./sw.js").catch(() => {});
      });
    }

    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      state.deferredInstallPrompt = e;
    });

    window.addEventListener("appinstalled", () => {
      state.deferredInstallPrompt = null;
      closeInstallModal();
      showToast("🎉 「山海行纪」已安装到主屏幕！");
    });

    const syncOnlineStatus = () => {
      const banner = document.getElementById("offlineBanner");
      if (banner) banner.hidden = navigator.onLine !== false;
    };
    window.addEventListener("online", () => {
      syncOnlineStatus();
      showToast("网络已恢复，可刷新获取最新实时天气与攻略");
    });
    window.addEventListener("offline", syncOnlineStatus);
    syncOnlineStatus();
  }

  function openMobileSidebar() {
    document.getElementById("sidebar").classList.add("open");
    document.getElementById("sidebarBackdrop").classList.add("open");
  }

  function closeMobileSidebar() {
    document.getElementById("sidebar").classList.remove("open");
    document.getElementById("sidebarBackdrop").classList.remove("open");
  }

  function bindEvents() {
    document.getElementById("regionChips").addEventListener("click", (e) => {
      const chip = e.target.closest("[data-region]");
      if (!chip) return;
      state.regionFilter = chip.dataset.region;
      renderRegionChips();
      renderDestinationList();
    });

    document.getElementById("statusFilterGroup").addEventListener("click", (e) => {
      const tab = e.target.closest("[data-status]");
      if (!tab) return;
      state.statusFilter = tab.dataset.status;
      document.querySelectorAll(".status-tab").forEach((t) => {
        const active = t === tab;
        t.classList.toggle("active", active);
        t.setAttribute("aria-selected", String(active));
      });
      renderDestinationList();
    });

    const searchInput = document.getElementById("searchInput");
    const clearSearchBtn = document.getElementById("clearSearchBtn");
    searchInput.addEventListener("input", () => {
      state.searchQuery = searchInput.value.trim();
      clearSearchBtn.hidden = !state.searchQuery;
      renderDestinationList();
    });
    clearSearchBtn.addEventListener("click", () => {
      searchInput.value = "";
      state.searchQuery = "";
      clearSearchBtn.hidden = true;
      renderDestinationList();
    });

    document.getElementById("destinationList").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-id]");
      if (!btn) return;
      selectDestination(btn.dataset.id);
    });

    document.getElementById("brandHomeBtn").addEventListener("click", () => {
      closeMobileSidebar();
      navigateToSubsite("home");
    });
    document.getElementById("openOverviewBtn")?.addEventListener("click", () => {
      closeMobileSidebar();
      navigateToSubsite("overview");
    });
    document.getElementById("openBookmarksSidebarBtn")?.addEventListener("click", () => {
      closeMobileSidebar();
      navigateToSubsite("bookmarks");
    });
    document.getElementById("footerOverviewLink")?.addEventListener("click", () => {
      navigateToSubsite("overview");
    });
    document.getElementById("footerApiPortalLink")?.addEventListener("click", (e) => {
      if (!isProdApexOrSubdomain()) {
        e.preventDefault();
        navigateToSubsite("api");
      }
    });
    document.getElementById("footerApiDiagLink")?.addEventListener("click", openApiModal);
    document.getElementById("navHomeBtn")?.addEventListener("click", () => navigateToSubsite("home"));
    document.getElementById("navGuideBtn")?.addEventListener("click", () => navigateToSubsite("guide"));
    document.getElementById("navMapBtn")?.addEventListener("click", () => navigateToSubsite("map"));
    document.getElementById("navFoodBtn")?.addEventListener("click", () => navigateToSubsite("food"));
    document.getElementById("navPlanBtn")?.addEventListener("click", () => navigateToSubsite("plan"));
    document.getElementById("navOverviewBtn")?.addEventListener("click", () => navigateToSubsite("overview"));
    document.getElementById("navApiPortalBtn")?.addEventListener("click", () => navigateToSubsite("api"));
    document.getElementById("navBookmarksBtn")?.addEventListener("click", () => {
      state.view = "bookmarks";
      renderCurrentView();
    });

    document.getElementById("openApiModalBtn")?.addEventListener("click", openApiModal);
    document.getElementById("openApiModalFooterBtn")?.addEventListener("click", () => {
      closeMobileSidebar();
      openApiModal();
    });
    document.getElementById("closeApiModalBtn").addEventListener("click", closeApiModal);
    document.getElementById("apiModal").addEventListener("click", (e) => {
      if (e.target.id === "apiModal") closeApiModal();
    });

    document.getElementById("apiModal").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-ping-provider]");
      if (!btn) return;
      runSinglePing(btn.dataset.pingProvider);
    });

    document.getElementById("testAllApisBtn").addEventListener("click", async () => {
      const draft = readDraftApiConfig();
      const targets = ["open-meteo", "fx", "wiki"];
      if (draft.amapKey || window.TravelApiConnectors.hasProviderKey("amapKey")) targets.push("amap");
      if (draft.googlePlacesKey || window.TravelApiConnectors.hasProviderKey("googlePlacesKey")) targets.push("google");
      if (draft.tripadvisorKey || window.TravelApiConnectors.hasProviderKey("tripadvisorKey")) targets.push("tripadvisor");
      if (draft.unsplashKey || window.TravelApiConnectors.hasProviderKey("unsplashKey")) targets.push("unsplash");
      if (draft.pexelsKey || window.TravelApiConnectors.hasProviderKey("pexelsKey")) targets.push("pexels");
      await Promise.all(targets.map((p) => runSinglePing(p)));
    });

    document.getElementById("saveApiConfigBtn").addEventListener("click", () => {
      window.TravelApiConnectors.saveConfig(readDraftApiConfig());
      updateApiStatusDot();
      closeApiModal();
      showToast("API 配置已保存，正在刷新实时天气、汇率与实景…");
      if (state.view === "guide" && guides[state.selectedId]) {
        hydrateLiveApis(guides[state.selectedId], true);
      }
    });

    document.getElementById("syncServerKeysBtn").addEventListener("click", async () => {
      const draft = readDraftApiConfig();
      window.TravelApiConnectors.saveConfig(draft);
      const res = await window.TravelApiConnectors.saveKeysToLocalServer(draft);
      if (res?.ok) {
        showToast("已安全同步保存至 config/api_keys.local.json");
        openApiModal();
      } else {
        showToast(res?.message || "写入本机配置失败");
      }
    });

    document.getElementById("copyCfEnvBtn")?.addEventListener("click", async () => {
      const d = readDraftApiConfig();
      const lines = [
        `AMAP_API_KEY=${d.amapKey || "<填入高德Web服务Key>"}`,
        `GOOGLE_PLACES_API_KEY=${d.googlePlacesKey || "<填入GooglePlacesKey>"}`,
        `TRIPADVISOR_API_KEY=${d.tripadvisorKey || "<填入TripAdvisorKey>"}`,
        `UNSPLASH_ACCESS_KEY=${d.unsplashKey || "<填入UnsplashKey>"}`,
        `PEXELS_API_KEY=${d.pexelsKey || "<填入PexelsKey>"}`,
      ].join("\n");
      try {
        await navigator.clipboard.writeText(lines);
        showToast("📋 已复制 Cloudflare 环境变量清单，可直接粘贴到 Cloudflare Pages 设置！");
      } catch {
        showToast("复制失败，请手动复制对应 Key");
      }
    });

    // Warm Paper / Ink Night Theme Switcher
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
      showToast(cur === "dark" ? "🌙 已切换至墨韵夜间护眼主题" : "☀️ 已切换至宣纸日间主题");
    });

    document.getElementById("resetApiConfigBtn").addEventListener("click", () => {
      window.TravelApiConnectors.resetConfig();
      updateApiStatusDot();
      closeApiModal();
      showToast("已恢复默认数据源配置");
      if (state.view === "guide" && guides[state.selectedId]) {
        hydrateLiveApis(guides[state.selectedId], true);
      }
    });

    document.getElementById("printGuideBtn").addEventListener("click", () => window.print());

    // Ensure printing expands all folded sections and paginated cards temporarily
    let printSavedState = null;
    window.addEventListener("beforeprint", () => {
      const closedDetails = Array.from(
        document.querySelectorAll("details.editorial-fold, details.tip-fold, details.card-detail-fold, details.fact-fold")
      ).filter((d) => !d.open);
      const hiddenExtras = Array.from(
        document.querySelectorAll("[data-extra-landmark], [data-extra-food], [data-extra-review]")
      ).filter((el) => el.hidden);
      closedDetails.forEach((d) => { d.open = true; });
      hiddenExtras.forEach((el) => { el.hidden = false; });
      printSavedState = { closedDetails, hiddenExtras };
    });
    window.addEventListener("afterprint", () => {
      if (!printSavedState) return;
      printSavedState.closedDetails.forEach((d) => { d.open = false; });
      printSavedState.hiddenExtras.forEach((el) => { el.hidden = true; });
      printSavedState = null;
    });

    // Browser back/forward hash navigation
    window.addEventListener("hashchange", () => {
      const next = detectInitialRoute();
      state.view = next.view;
      if (next.cityId) {
        state.selectedId = next.cityId;
        state.landmarkCategory = "全部";
        state.reviewPlatform = "全部";
      }
      state.citySubdomain = next.citySubdomain;
      renderCurrentView();
    });

    document.getElementById("openInstallTopBtn")?.addEventListener("click", openInstallModal);
    document.getElementById("openInstallSidebarBtn")?.addEventListener("click", () => {
      closeMobileSidebar();
      openInstallModal();
    });
    document.getElementById("closeInstallModalBtn")?.addEventListener("click", closeInstallModal);
    document.getElementById("closeInstallDoneBtn")?.addEventListener("click", closeInstallModal);
    document.getElementById("installModal")?.addEventListener("click", (e) => {
      if (e.target.id === "installModal") closeInstallModal();
    });
    document.getElementById("triggerNativeInstallBtn")?.addEventListener("click", async () => {
      if (!state.deferredInstallPrompt) return;
      state.deferredInstallPrompt.prompt();
      await state.deferredInstallPrompt.userChoice;
      state.deferredInstallPrompt = null;
      closeInstallModal();
    });

    document.getElementById("mobileTabbar")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-tab]");
      if (!btn) return;
      const tab = btn.dataset.tab;
      if (tab === "directory") {
        openMobileSidebar();
      } else if (tab === "install") {
        openInstallModal();
      } else {
        navigateToSubsite(tab);
      }
    });

    document.getElementById("openSidebarBtn").addEventListener("click", openMobileSidebar);
    document.getElementById("closeSidebarBtn").addEventListener("click", closeMobileSidebar);
    document.getElementById("sidebarBackdrop").addEventListener("click", closeMobileSidebar);

    document.getElementById("lightboxCloseBtn").addEventListener("click", closeLightbox);
    document.getElementById("lightboxPrevBtn").addEventListener("click", () => openLightbox(state.lightboxIndex - 1));
    document.getElementById("lightboxNextBtn").addEventListener("click", () => openLightbox(state.lightboxIndex + 1));
    document.getElementById("lightbox").addEventListener("click", (e) => {
      if (e.target.id === "lightbox") closeLightbox();
    });

    document.addEventListener("keydown", (e) => {
      const lbOpen = !document.getElementById("lightbox").hidden;
      const modalOpen = !document.getElementById("apiModal").hidden;
      const installOpen = !document.getElementById("installModal").hidden;
      if (e.key === "Escape") {
        if (lbOpen) closeLightbox();
        else if (modalOpen) closeApiModal();
        else if (installOpen) closeInstallModal();
      } else if (lbOpen && e.key === "ArrowLeft") {
        openLightbox(state.lightboxIndex - 1);
      } else if (lbOpen && e.key === "ArrowRight") {
        openLightbox(state.lightboxIndex + 1);
      } else if (
        e.key === "/" &&
        !lbOpen &&
        !modalOpen &&
        !installOpen &&
        !/INPUT|TEXTAREA/.test(document.activeElement?.tagName || "")
      ) {
        e.preventDefault();
        searchInput.focus();
      }
    });
  }

  // Boot
  renderSidebarStats();
  renderRegionChips();
  updateApiStatusDot();
  setupPwaSupport();
  bindEvents();
  renderCurrentView();
})();
