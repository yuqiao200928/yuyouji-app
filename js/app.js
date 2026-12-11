/**
 * 瑜游记 · 山海行纪 (yuyouji.app) — 主应用引擎（2.0 东方纸媒极简版 + 3D 地球）
 */

(function () {
  const BOOKMARK_KEY = "shanhai_travel_bookmarks_v1";
  const NOTES_KEY = "shanhai_travel_notes_v1";
  const VISITED_KEY = "yuyouji_visited_cities_v1";

  const DATA = window.TRAVEL_ATLAS_DATA;
  if (!DATA || !DATA.manifest) {
    document.getElementById("mainContent").innerHTML =
      '<div class="planned-preview"><h1>数据未加载</h1><p>请先运行 <code>python3 scripts/build_site.py</code> 生成数据包。</p></div>';
    return;
  }

  const manifest = DATA.manifest;
  const guides = DATA.guides || {};
  const icon = (name) => (window.EditorialIcons ? window.EditorialIcons.icon(name) : "");

  let overviewGlobeCtrl = null;
  function cleanupOverviewGlobe() {
    if (overviewGlobeCtrl) {
      try {
        overviewGlobeCtrl.destroy();
      } catch {}
      overviewGlobeCtrl = null;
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

  function pickInitialDestination() {
    const hash = decodeURIComponent((window.location.hash || "").replace(/^#/, ""));
    if (hash && manifest.destinations.some((d) => d.id === hash)) return hash;
    const inProgress = manifest.destinations.find((d) => d.status === "in-progress");
    if (inProgress) return inProgress.id;
    const completed = manifest.destinations.find((d) => d.status === "completed");
    if (completed) return completed.id;
    return manifest.destinations[0]?.id || "";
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
    if (sub && CITY_SUBDOMAIN_MAP[sub]) {
      return { view: "guide", cityId: CITY_SUBDOMAIN_MAP[sub], citySubdomain: `${sub}.yuyouji.app` };
    }
    const pathSlug = path.replace(/^\/+/, "").toLowerCase();
    if (pathSlug && CITY_SUBDOMAIN_MAP[pathSlug]) {
      return { view: "guide", cityId: CITY_SUBDOMAIN_MAP[pathSlug], citySubdomain: null };
    }
    if (hash === "overview") return { view: "overview", cityId: null, citySubdomain: null };
    if (hash === "bookmarks") return { view: "bookmarks", cityId: null, citySubdomain: null };
    return { view: "guide", cityId: null, citySubdomain: null };
  }

  const initialRoute = detectInitialRoute();

  const state = {
    view: initialRoute.view,
    selectedId: initialRoute.cityId || pickInitialDestination(),
    citySubdomain: initialRoute.citySubdomain,
    regionFilter: "全部",
    statusFilter: "all",
    searchQuery: "",
    landmarkCategory: "全部",
    reviewPlatform: "全部",
    liveReviewsByCity: {},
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
      const targetMap = {
        guide: "https://yuyouji.app/",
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
    if (history.replaceState && ["map", "food", "plan", "api", "overview", "bookmarks"].includes(viewName)) {
      history.replaceState(null, "", `#${viewName}`);
    }
    renderCurrentView();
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
      showToast("已移出收藏手账");
    } else {
      list.push(cityId);
      showToast("已收藏至个人手账");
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
    showToast("出行手账已保存");
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.hidden = true;
    }, 2600);
  }

  function platformClass(name) {
    const s = String(name || "");
    if (s.includes("Google")) return "google";
    if (s.includes("TripAdvisor")) return "tripadvisor";
    if (s.includes("我的实测")) return "user-own";
    return "";
  }

  function statusBadgeHtml(dest) {
    if (dest.status === "completed") return '<span class="dest-status-badge completed">完结</span>';
    if (dest.status === "in-progress") {
      return `<span class="dest-status-badge in-progress">${dest.currentStage}/${dest.totalStages}</span>`;
    }
    return `<span class="dest-status-badge planned">${dest.mode === "single-day" ? "1R" : "3R"}</span>`;
  }

  function buildPlatformLinksHtml(cityName, itemName, region, isFood) {
    const q = encodeURIComponent(`${cityName} ${itemName}`);
    const links = [
      { label: "小红书笔记 ↗", url: `https://www.xiaohongshu.com/search_result?keyword=${q}` },
      { label: "马蜂窝 ↗", url: `https://www.mafengwo.cn/search/q.php?q=${q}` },
      { label: "高德定位 ↗", url: `https://www.amap.com/search?query=${q}` },
    ];
    if (region === "港澳" && isFood) {
      const orBase = cityName.includes("澳门")
        ? "https://www.openrice.com/zh/macau/restaurants?what="
        : "https://www.openrice.com/zh/hongkong/restaurants?what=";
      links.splice(1, 0, { label: "OpenRice ↗", url: `${orBase}${encodeURIComponent(itemName)}` });
    }
    return `
      <div class="card-platform-links">
        ${links
          .map(
            (l) =>
              `<a class="ext-chip-link" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.label)}</a>`
          )
          .join("")}
      </div>`;
  }

  function renderSidebarStats() {
    const s = manifest.stats;
    const pct = s.totalPlanned ? Math.max(4, Math.round((s.unlockedCount / s.totalPlanned) * 100)) : 0;
    document.getElementById("sidebarStats").innerHTML = `
      <div class="mini-progress-top">
        <span>ARCHIVE INDEX</span>
        <strong>${String(s.unlockedCount).padStart(2, "0")} / ${s.totalPlanned}</strong>
      </div>
      <div class="mini-progress-bar">
        <div class="mini-progress-fill" style="width:${pct}%"></div>
      </div>
      <div class="mini-stat-pills">
        <span>地标 ${s.totalLandmarks}</span>
        <span>食肆 ${s.totalFoods}</span>
        <span>口碑 ${s.totalReviews}</span>
      </div>`;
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
      container.innerHTML = `<div class="empty-live-box" style="margin:12px;">未检索到匹配目的地。</div>`;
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

  async function updateApiStatusDot() {
    const cfg = window.TravelApiConnectors.getConfig();
    await window.TravelApiConnectors.detectProxy();
    const dot = document.getElementById("apiStatusDot");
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
  }

  function updateTopbarNav() {
    document.querySelectorAll(".view-pill").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.view === state.view);
    });
    document.querySelectorAll(".tabbar-btn[data-tab]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tab === state.view);
    });

    const bc = document.getElementById("breadcrumb");
    if (state.view === "overview") {
      bc.innerHTML = `YUYOUJI / <strong>总览与 3D 舆图</strong>`;
      document.title = "瑜游记 · 总览与 3D 山海舆图";
    } else if (state.view === "bookmarks") {
      bc.innerHTML = `YUYOUJI / <strong>个人手账</strong>`;
      document.title = "瑜游记 · 个人旅行手账";
    } else if (state.view === "map") {
      bc.innerHTML = `MAP.YUYOUJI.APP / <strong>3D 舆图</strong>`;
      document.title = "瑜游记 3D 舆图 · map.yuyouji.app";
    } else if (state.view === "food") {
      bc.innerHTML = `FOOD.YUYOUJI.APP / <strong>寻味</strong>`;
      document.title = "瑜游记寻味 · food.yuyouji.app";
    } else if (state.view === "plan") {
      bc.innerHTML = `PLAN.YUYOUJI.APP / <strong>行程</strong>`;
      document.title = "瑜游记行程规划 · plan.yuyouji.app";
    } else if (state.view === "api") {
      bc.innerHTML = `API.YUYOUJI.APP / <strong>开放接口</strong>`;
      document.title = "瑜游记开放 API · api.yuyouji.app";
    } else {
      const dest = manifest.destinations.find((d) => d.id === state.selectedId);
      if (dest) {
        bc.innerHTML = `${state.citySubdomain ? esc(state.citySubdomain.toUpperCase()) : "YUYOUJI"} / ${esc(dest.region)} / <strong>${esc(dest.name)}</strong>`;
        document.title = `${dest.name}行纪 · 瑜游记`;
      } else {
        bc.textContent = "YUYOUJI.APP";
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

    if (gridEl) {
      gridEl.innerHTML = visibleReviews
        .map((rev, idx) => {
          const hasProsCons = (rev.pros && rev.pros.length) || (rev.cons && rev.cons.length);
          const srcUrl = safeUrl(rev.sourceUrl);
          const reactKey = `rev:${guide.id}:${rev.id || idx}:${rev.target || ""}`;
          const liked = window.TravelInteractive ? window.TravelInteractive.isReacted(reactKey) : false;
          return `
            <div class="review-card">
              <div class="review-top">
                <span class="platform-badge ${platformClass(rev.platform)}">${esc(rev.platform)}</span>
                <div style="display:flex;align-items:center;gap:6px;">
                  <span class="review-rating">${esc(rev.rating || "-")} / 5.0 · ${esc(rev.topic || "")}</span>
                  ${rev.isUserOwn ? `<button class="btn ghost btn-xs" data-del-urev="${esc(rev.id)}">删除</button>` : ""}
                </div>
              </div>
              <div class="review-target">${esc(rev.target || "")}</div>
              <blockquote class="review-quote">“${esc(rev.quote || "")}”</blockquote>
              ${
                hasProsCons
                  ? `
                <div class="pros-cons-grid">
                  <div class="pros-box">
                    <strong>PROS · 亮点</strong>
                    <ul>${(rev.pros || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
                  </div>
                  <div class="cons-box">
                    <strong>NOTES · 避坑</strong>
                    <ul>${(rev.cons || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
                  </div>
                </div>`
                  : ""
              }
              <div class="review-footer">
                <span>${esc(rev.author ? `${rev.author} · ` : "")}${esc(rev.sourceLabel || "")}</span>
                <span style="display:flex;align-items:center;gap:8px;">
                  <button class="btn ghost btn-xs" data-react-key="${esc(reactKey)}">${liked ? "已赞有用" : "有用"}</button>
                  <span>${esc(rev.date || "")}</span>
                  ${srcUrl ? `<a class="wiki-link" style="margin:0;" href="${esc(srcUrl)}" target="_blank" rel="noopener noreferrer">原帖 ↗</a>` : ""}
                </span>
              </div>
            </div>`;
        })
        .join("");

      gridEl.querySelectorAll("[data-del-urev]").forEach((btn) =>
        btn.addEventListener("click", () => {
          window.TravelInteractive?.deleteUserReview(guide.id, btn.dataset.delUrev);
          showToast("已删除个人实测点评");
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
  }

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
    const coordStr = geo.lat ? `${geo.lat.toFixed(2)}°N · ${geo.lng.toFixed(2)}°E` : "";

    let stageCardHtml = "";
    if (guide.stagePlan?.length) {
      const nextStageIdx = guide.stagePlan.findIndex((s) => s.status !== "completed");
      stageCardHtml = `
        <section class="stage-card" aria-label="编撰与迭代进度">
          <div class="stage-card-header">
            <h2>编撰进度 — ${guide.status === "completed" ? "已完结归档" : `第 ${guide.currentStage} / ${guide.totalStages} 轮`}</h2>
            <span class="stage-card-meta">UPDATED ${esc(guide.lastUpdated)} · ${esc(manifest.strategy?.schedule || "每 5 小时更新")}</span>
          </div>
          <div class="stage-steps">
            ${guide.stagePlan
              .map((sp, i) => {
                const cls = sp.status === "completed" ? "completed" : i === nextStageIdx ? "next" : "";
                const statusTxt =
                  sp.status === "completed"
                    ? `DONE ${esc(sp.completedDate || "")}`
                    : i === nextStageIdx
                    ? "NEXT UP"
                    : "QUEUED";
                return `
                  <div class="stage-step ${cls}">
                    <div class="stage-step-head">
                      <span>PART 0${sp.stage}</span>
                      <span>${statusTxt}</span>
                    </div>
                    <div class="stage-step-title">${esc(sp.title)}</div>
                    <p class="stage-step-desc">${esc(sp.description)}</p>
                  </div>`;
              })
              .join("")}
          </div>
        </section>`;
    }

    const qf = guide.quickFacts || {};
    const factDefs = [
      ["SEASON · 最佳季节", qf.bestSeason],
      ["DURATION · 建议天数", qf.recommendedDays],
      ["BUDGET · 日均预算", qf.budgetPerDay],
      ["LANGUAGE · 语言沟通", qf.language],
      ["PAYMENT · 货币支付", qf.currency],
      ["TRANSIT · 交通脉络", qf.transportTip],
    ].filter((x) => x[1]);

    const allLandmarks = guide.landmarks?.items || [];
    const lmCategories = ["全部", ...new Set(allLandmarks.map((x) => x.category).filter(Boolean))];
    if (!lmCategories.includes(state.landmarkCategory)) state.landmarkCategory = "全部";
    const visibleLandmarks =
      state.landmarkCategory === "全部"
        ? allLandmarks
        : allLandmarks.filter((x) => x.category === state.landmarkCategory);

    const heroImg = safeUrl(guide.hero?.image);

    main.innerHTML = `
      <article class="guide-article">
        ${
          state.citySubdomain
            ? `<div class="city-subdomain-banner">
                <span>直达专题域名 <strong>https://${esc(state.citySubdomain)}</strong></span>
                <a class="wiki-link" style="margin:0;" href="https://yuyouji.app/" target="_self">返回瑜游记全部 32 城 →</a>
              </div>`
            : ""
        }

        <section class="guide-hero">
          ${
            heroImg
              ? `<img class="guide-hero-img lightbox-trigger" src="${esc(heroImg)}" alt="${esc(guide.name)}" data-caption="${esc(guide.name)} · ${esc(guide.hero?.imageLabel || guide.subtitle)}" />`
              : ""
          }
          <div class="guide-hero-scrim"></div>
          <div class="guide-hero-body">
            <div class="hero-top-row">
              <span class="hero-badge">NO.${String(dest.order).padStart(2, "0")} · ${esc(guide.region)}${coordStr ? ` · ${esc(coordStr)}` : ""}</span>
              <div class="hero-actions">
                <button class="hero-action-pill ${isSaved ? "saved" : ""}" id="toggleBookmarkBtn">
                  ${icon(isSaved ? "bookmarkFilled" : "bookmark")}
                  <span>${isSaved ? "已收藏" : "收藏本城"}</span>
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
                ${(guide.hero?.tags || []).map((t) => `<span class="tag-pill">/ ${esc(t)}</span>`).join("")}
              </div>
              <span class="hero-credit">${esc(guide.hero?.imageLabel || "")}</span>
            </div>
          </div>
        </section>

        <!-- Real-time Telemetry Strip -->
        <section class="live-telemetry-grid ${needsFx ? "" : "single"}" aria-label="实时气象与汇率">
          <div class="telemetry-card" id="weatherCard">
            <div class="telemetry-head">
              <span>WEATHER &amp; AQI · ${esc(guide.name)}实时气象</span>
              <span>OPEN-METEO</span>
            </div>
            <div id="weatherCardBody" style="font-size:12.5px;color:var(--ink-muted);">正在同步实时气象与空气质量…</div>
          </div>

          ${
            needsFx
              ? `
            <div class="telemetry-card" id="fxCard">
              <div class="telemetry-head">
                <span>EXCHANGE · ${esc(geo.currencyCode)} / CNY</span>
                <span id="fxProviderLabel">REAL-TIME FX</span>
              </div>
              <div id="fxCardBody" style="font-size:12.5px;color:var(--ink-muted);">正在同步今日实时汇率…</div>
            </div>`
              : ""
          }
        </section>

        ${stageCardHtml}

        <!-- Monocle-style Hairline Spec Grid -->
        <section class="quick-facts-grid" aria-label="行前规格速览">
          ${factDefs
            .map(
              ([label, val]) => `
            <div class="fact-card">
              <div class="fact-label">${esc(label)}</div>
              <div class="fact-value">${esc(val)}</div>
            </div>`
            )
            .join("")}
        </section>

        <!-- Minimal Chapter TOC -->
        <nav class="chapter-toc" aria-label="章节索引">
          <a class="toc-link active" href="#sec-overview">01 印象</a>
          <a class="toc-link" href="#sec-history">02 人文历史</a>
          <a class="toc-link" href="#sec-landmarks">03 地标机位 (${allLandmarks.length})</a>
          <a class="toc-link" href="#sec-foods">04 寻味食肆 (${(guide.foods?.items || []).length})</a>
          <a class="toc-link" href="#sec-itinerary">05 漫游动线</a>
          <a class="toc-link" href="#sec-tips">06 行前备忘</a>
          <a class="toc-link" href="#sec-reviews">07 真实口碑 (<span id="tocReviewCount">${(guide.reviews?.items || []).length}</span>)</a>
          <a class="toc-link" href="#sec-live-gallery">08 实景图库</a>
        </nav>

        <!-- 01 Overview -->
        <section class="guide-section" id="sec-overview">
          <div class="section-header">
            <div>
              <div class="section-kicker">01 / OVERVIEW</div>
              <h2>城市印象与百科档案</h2>
            </div>
          </div>
          <div class="overview-grid">
            <div class="editorial-prose"><p>${esc(guide.overview || "")}</p></div>
            <div class="wiki-live-card" id="wikiLiveCard">
              <div class="wiki-live-head">
                <span>WIKIPEDIA ARCHIVE</span>
                <span>EDGE SYNC</span>
              </div>
              <div class="wiki-live-body" id="wikiLiveBody">正在同步中文维基百科摘要…</div>
            </div>
          </div>
        </section>

        <!-- 02 History & Culture -->
        <section class="guide-section" id="sec-history">
          <div class="section-header">
            <div>
              <div class="section-kicker">02 / HISTORY &amp; CULTURE</div>
              <h2>人文脉络与城市肌理</h2>
            </div>
          </div>
          ${guide.historyAndCulture?.summary ? `<p class="history-lead">${esc(guide.historyAndCulture.summary)}</p>` : ""}

          ${
            guide.historyAndCulture?.timeline?.length
              ? `
            <h3 class="sub-heading">历史时间轴</h3>
            <div class="timeline">
              ${guide.historyAndCulture.timeline
                .map(
                  (t) => `
                <div class="timeline-item">
                  <div class="timeline-period">${esc(t.period)}</div>
                  <div>
                    <h4 class="timeline-title">${esc(t.title)}</h4>
                    <p class="timeline-detail">${esc(t.detail)}</p>
                  </div>
                </div>`
                )
                .join("")}
            </div>`
              : ""
          }

          ${
            guide.historyAndCulture?.culturalThemes?.length
              ? `
            <h3 class="sub-heading">文化符号</h3>
            <div class="themes-grid">
              ${guide.historyAndCulture.culturalThemes
                .map((th) => {
                  const img = safeUrl(th.image);
                  return `
                  <div class="theme-card">
                    ${img ? `<img class="theme-card-img lightbox-trigger" loading="lazy" decoding="async" src="${esc(img)}" alt="${esc(th.title)}" data-caption="${esc(th.title)}${th.photoCredit ? ` · ${esc(th.photoCredit)}` : ""}" />` : ""}
                    <div class="theme-card-body">
                      <h4>${esc(th.title)}</h4>
                      <p>${esc(th.description)}</p>
                      ${th.whereToFeel ? `<div class="where-box"><strong>实地感受：</strong>${esc(th.whereToFeel)}</div>` : ""}
                    </div>
                  </div>`;
                })
                .join("")}
            </div>`
              : ""
          }

          ${
            guide.historyAndCulture?.neighborhoods?.length
              ? `
            <h3 class="sub-heading">片区格局</h3>
            <div class="neighborhood-grid">
              ${guide.historyAndCulture.neighborhoods
                .map(
                  (nb) => `
                <div class="neighborhood-card">
                  <h4>${esc(nb.name)}</h4>
                  <div class="neighborhood-vibe">${esc(nb.vibe)}</div>
                  <p>${esc(nb.highlights)}</p>
                </div>`
                )
                .join("")}
            </div>`
              : ""
          }
        </section>

        <!-- 03 Landmarks -->
        <section class="guide-section" id="sec-landmarks">
          <div class="section-header">
            <div>
              <div class="section-kicker">03 / LANDMARKS &amp; VIEWPOINTS</div>
              <h2>核心地标与出片机位</h2>
            </div>
          </div>
          ${guide.landmarks?.stageNote ? `<div class="stage-notice">${esc(guide.landmarks.stageNote)}</div>` : ""}
          ${
            lmCategories.length > 2
              ? `<div class="filter-row" id="landmarkCategoryRow">${lmCategories
                  .map((cat) => `<button class="filter-pill ${state.landmarkCategory === cat ? "active" : ""}" data-lm-cat="${esc(cat)}">${esc(cat)}</button>`)
                  .join("")}</div>`
              : ""
          }
          <div class="cards-grid">
            ${visibleLandmarks
              .map((spot, idx) => {
                const img = safeUrl(spot.image);
                const mk = window.TravelInteractive?.getSpotMarks()[`${guide.id}::${spot.name}`] || "";
                const lbl = mk === "been" ? "已打卡" : mk === "want" ? "已在想去" : "标记想去";
                return `
                <div class="place-card">
                  <div class="place-media">
                    ${img ? `<img class="lightbox-trigger" loading="lazy" decoding="async" src="${esc(img)}" alt="${esc(spot.name)}" data-caption="${esc(spot.name)} · ${esc(spot.district || "")}${spot.photoCredit ? ` · ${esc(spot.photoCredit)}` : ""}" />` : ""}
                    <span class="media-badge-tl">${esc(spot.category || "地标")}</span>
                    ${spot.rating ? `<span class="media-badge-tr">${esc(spot.rating)}</span>` : ""}
                  </div>
                  <div class="place-body">
                    <div class="place-head">
                      <h3>${esc(spot.name)}</h3>
                      <div class="place-sub">${esc(spot.district || "")} · 建议 ${esc(spot.recommendedDuration || "1-2小时")}</div>
                    </div>
                    <p class="place-desc">${esc(spot.description || "")}</p>
                    <div class="meta-kv-list">
                      <div><strong>门票：</strong>${esc(spot.ticketInfo || "详见现场")}</div>
                      <div><strong>光影与时段：</strong>${esc(spot.bestTime || "全天皆宜")}</div>
                    </div>
                    ${spot.photoSpot ? `<div class="photo-spot-box"><strong>机位：</strong>${esc(spot.photoSpot)}</div>` : ""}
                    <div class="amap-slot-target" id="amap-landmark-${idx}"></div>
                    <div class="card-interactive-bar">
                      <button class="btn ${mk ? "primary" : "ghost"} btn-xs" data-spot-mark="${esc(spot.name)}">${lbl}</button>
                      <button class="btn ghost btn-xs" data-add-plan-place="${esc(spot.name)}" data-add-plan-note="${esc(spot.district || "")} · ${esc(spot.recommendedDuration || "")}">+ 加入行程</button>
                    </div>
                    ${buildPlatformLinksHtml(guide.name, spot.name, guide.region, false)}
                  </div>
                </div>`;
              })
              .join("")}
          </div>
        </section>

        <!-- 04 Gastronomy -->
        <section class="guide-section" id="sec-foods">
          <div class="section-header">
            <div>
              <div class="section-kicker">04 / GASTRONOMY</div>
              <h2>地道寻味与老字号</h2>
            </div>
          </div>
          ${guide.foods?.stageNote ? `<div class="stage-notice">${esc(guide.foods.stageNote)}</div>` : ""}
          <div class="cards-grid">
            ${(guide.foods?.items || [])
              .map((food, idx) => {
                const img = safeUrl(food.image);
                const mk = window.TravelInteractive?.getFoodMarks()[`${guide.id}::${food.name}`] || "";
                const lbl = mk === "eaten" ? "已吃过" : mk === "want" ? "已在想吃" : "加入想吃";
                return `
                <div class="place-card">
                  <div class="place-media">
                    ${img ? `<img class="lightbox-trigger" loading="lazy" decoding="async" src="${esc(img)}" alt="${esc(food.name)}" data-caption="${esc(food.name)} · ${esc(food.type || "")}${food.photoCredit ? ` · ${esc(food.photoCredit)}` : ""}" />` : ""}
                    <span class="media-badge-tl">${esc(food.type || "食肆")}</span>
                    ${food.avgPrice ? `<span class="media-badge-tr">${esc(food.avgPrice)}</span>` : ""}
                  </div>
                  <div class="place-body">
                    <div class="place-head">
                      <h3>${esc(food.name)}</h3>
                      <div class="place-sub">${esc(food.district || "")}</div>
                    </div>
                    <div class="dish-tags">
                      ${(food.mustOrder || []).map((d) => `<span class="dish-tag">${esc(d)}</span>`).join("")}
                    </div>
                    <p class="place-desc">${esc(food.description || "")}</p>
                    ${food.localVerdict ? `<div class="verdict-box"><strong>口碑：</strong>${esc(food.localVerdict)}</div>` : ""}
                    ${food.tip ? `<div class="tip-inline">贴士：${esc(food.tip)}</div>` : ""}
                    <div class="amap-slot-target" id="amap-food-${idx}"></div>
                    <div class="card-interactive-bar">
                      <button class="btn ${mk ? "primary" : "ghost"} btn-xs" data-food-mark="${esc(food.name)}">${lbl}</button>
                      <button class="btn ghost btn-xs" data-add-plan-place="${esc(food.name)}" data-add-plan-note="${esc(food.avgPrice || "")} · ${esc((food.mustOrder || []).slice(0, 2).join("、"))}">+ 加入行程</button>
                    </div>
                    ${buildPlatformLinksHtml(guide.name, food.name, guide.region, true)}
                  </div>
                </div>`;
              })
              .join("")}
          </div>
        </section>

        <!-- 05 Itineraries -->
        <section class="guide-section" id="sec-itinerary">
          <div class="section-header">
            <div>
              <div class="section-kicker">05 / CURATED ROUTES</div>
              <h2>推荐漫游动线</h2>
            </div>
          </div>
          ${guide.itineraries?.stageNote ? `<div class="stage-notice">${esc(guide.itineraries.stageNote)}</div>` : ""}
          ${(guide.itineraries?.routes || [])
            .map(
              (route) => `
            <div class="route-card">
              <div class="route-head">
                <h3>${esc(route.title)}</h3>
                <span class="route-pace">${esc(route.pace || "")}</span>
              </div>
              <div class="route-stops">
                ${(route.stops || [])
                  .map(
                    (stop) => `
                  <div class="route-stop">
                    <div class="stop-time">${esc(stop.time || "")}</div>
                    <div class="stop-body">
                      <h4>${esc(stop.place)}</h4>
                      <p>${esc(stop.detail)}</p>
                    </div>
                  </div>`
                  )
                  .join("")}
              </div>
            </div>`
            )
            .join("")}
        </section>

        <!-- 06 Practical Tips -->
        <section class="guide-section" id="sec-tips">
          <div class="section-header">
            <div>
              <div class="section-kicker">06 / FIELD NOTES</div>
              <h2>行前准备与避坑备忘</h2>
            </div>
          </div>
          <div class="tips-grid">
            ${(guide.practicalTips || [])
              .map(
                (tip) => `
              <div class="tip-card">
                <span class="tip-category">${esc(tip.category || "NOTE")}</span>
                <h3>${esc(tip.title)}</h3>
                <p>${esc(tip.detail)}</p>
              </div>`
              )
              .join("")}
          </div>
        </section>

        <!-- 07 Reviews -->
        <section class="guide-section" id="sec-reviews">
          <div class="section-header">
            <div>
              <div class="section-kicker">07 / FIELD REVIEWS</div>
              <h2>多平台真实游客口碑</h2>
            </div>
          </div>
          ${guide.reviews?.stageNote ? `<div class="stage-notice">${esc(guide.reviews.stageNote)}</div>` : ""}
          <div class="live-reviews-bar" id="liveReviewsBar">
            <span id="liveReviewsStatus">正在检测 Google Places / TripAdvisor 实时点评扩展…</span>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button class="btn primary btn-xs" id="toggleComposerBtn">写我的实测点评</button>
              <button class="btn ghost btn-xs" id="openApiFromReviewsBtn">接入实时评论 API</button>
            </div>
          </div>

          <form class="user-review-composer" id="userReviewComposer" hidden>
            <div class="composer-grid">
              <input type="text" id="urevTarget" class="api-input" style="margin:0;" list="urevTargetList" placeholder="选择或输入评价的地标 / 餐厅名称" required />
              <datalist id="urevTargetList">
                ${(guide.landmarks?.items || []).map((x) => `<option value="${esc(x.name)}"></option>`).join("")}
                ${(guide.foods?.items || []).map((x) => `<option value="${esc(x.name)}"></option>`).join("")}
              </datalist>
              <select id="urevRating" class="api-input" style="margin:0;">
                <option value="5">5.0 — 强烈推荐</option>
                <option value="4.5">4.5 — 很不错</option>
                <option value="4">4.0 — 值得一去</option>
                <option value="3">3.0 — 中规中矩</option>
                <option value="2">2.0 — 建议避坑</option>
              </select>
            </div>
            <textarea id="urevQuote" class="notes-textarea" style="min-height:70px;margin-bottom:10px;" placeholder="记录你的真实体验、排队情况、推荐菜品或避坑提醒…" required></textarea>
            <div class="composer-grid">
              <input type="text" id="urevPros" class="api-input" style="margin:0;" placeholder="一句话亮点（可选）" />
              <input type="text" id="urevCons" class="api-input" style="margin:0;" placeholder="一句话槽点或避坑（可选）" />
            </div>
            <div style="display:flex;justify-content:flex-end;gap:8px;">
              <button type="button" class="btn ghost btn-sm" id="cancelComposerBtn">取消</button>
              <button type="submit" class="btn primary btn-sm">发布至口碑区</button>
            </div>
          </form>

          <div class="filter-row" id="reviewPlatformRow"></div>
          <div class="reviews-grid" id="reviewsGridContainer"></div>

          <div class="notes-card">
            <h3>个人出行手账 — ${esc(guide.name)}</h3>
            <p>记录航班住宿备忘、预约时间或私人想去清单，自动保存于本机浏览器。</p>
            <textarea class="notes-textarea" id="cityNoteInput" placeholder="在此写下你的行程备忘…">${esc(savedNote)}</textarea>
            <div class="notes-actions">
              <span style="font-size:11.5px;color:var(--ink-muted);">本地持久化存储 · 支持在「总览」导出 JSON 备份</span>
              <button class="btn primary btn-sm" id="saveCityNoteBtn">保存手账</button>
            </div>
          </div>
        </section>

        <!-- 08 Live Gallery -->
        <section class="guide-section" id="sec-live-gallery">
          <div class="section-header">
            <div>
              <div class="section-kicker">08 / LIVE PHOTO ARCHIVE</div>
              <h2>开源实景摄影图库</h2>
            </div>
          </div>
          <div class="live-toolbar">
            <div class="live-status-text" id="liveGalleryStatus">正在同步「${esc(guide.name)}」实景摄影…</div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button class="btn ghost btn-sm" id="refreshLiveBtn">刷新实景</button>
              <button class="btn primary btn-sm" id="openApiFromGalleryBtn">数据源配置</button>
            </div>
          </div>
          <div class="live-gallery-grid" id="liveGalleryGrid"></div>
        </section>
      </article>
    `;

    renderReviewsGrid(guide);

    document.getElementById("toggleBookmarkBtn")?.addEventListener("click", () => toggleBookmark(guide.id));
    document.getElementById("saveCityNoteBtn")?.addEventListener("click", () => {
      saveCityNote(guide.id, document.getElementById("cityNoteInput").value);
    });
    document.getElementById("refreshLiveBtn")?.addEventListener("click", () => hydrateLiveApis(guide, true));
    document.getElementById("openApiFromGalleryBtn")?.addEventListener("click", openApiModal);
    document.getElementById("openApiFromReviewsBtn")?.addEventListener("click", openApiModal);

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

    main.querySelectorAll("[data-spot-mark]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const next = window.TravelInteractive?.toggleSpotMark(guide.id, btn.dataset.spotMark);
        btn.textContent = next === "been" ? "已打卡" : next === "want" ? "已在想去" : "标记想去";
        btn.className = `btn ${next ? "primary" : "ghost"} btn-xs`;
        showToast(next === "been" ? "已打卡该地标" : next === "want" ? "已加入想去清单" : "已取消标记");
      })
    );
    main.querySelectorAll("[data-food-mark]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const next = window.TravelInteractive?.toggleFoodMark(guide.id, btn.dataset.foodMark);
        btn.textContent = next === "eaten" ? "已吃过" : next === "want" ? "已在想吃" : "加入想吃";
        btn.className = `btn ${next ? "primary" : "ghost"} btn-xs`;
        showToast(next === "eaten" ? "已打卡吃过" : next === "want" ? "已加入想吃清单" : "已取消标记");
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
        showToast(added ? `已加入「${guide.name}」Day 1 行程` : `「${btn.dataset.addPlanPlace}」已在行程中`);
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
      showToast("个人实测点评已发布");
    });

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
          <strong>高德 POI：</strong>
          ${poi.rating ? `评分 ${esc(poi.rating)} · ` : ""}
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
                      `<img class="lightbox-trigger" src="${esc(safeUrl(u))}" alt="${esc(title)}商户实拍" data-caption="${esc(title)} · 高德地图实拍" onerror="this.remove()" />`
                  )
                  .join("")}
              </div>`
            : ""
        }
      </div>`;
    bindLightboxTriggers();
  }

  async function hydrateLiveApis(guide, forceRefresh) {
    const cfg = window.TravelApiConnectors.getConfig();
    if (forceRefresh) window.TravelApiConnectors.saveConfig(cfg);
    const pInfo = await window.TravelApiConnectors.detectProxy();
    const dest = manifest.destinations.find((d) => d.id === guide.id) || {};
    const geo = guide.geo || dest.geo || {};

    // 1. Live Weather + AQI
    const weatherBody = document.getElementById("weatherCardBody");
    if (weatherBody) {
      if (!cfg.enableWeather) {
        weatherBody.innerHTML = `<span style="color:var(--ink-muted);">已在数据源设置中关闭气象接口。</span>`;
      } else if (geo.lat != null && geo.lng != null) {
        const w = await window.TravelApiConnectors.fetchWeather(geo.lat, geo.lng);
        if (w && document.getElementById("weatherCardBody")) {
          document.getElementById("weatherCardBody").innerHTML = `
            <div class="weather-now-row">
              <div class="weather-main">
                <div class="weather-temp-lg">${esc(w.current.temp)}°C</div>
                <div>
                  <div class="weather-sub">${esc(w.current.label)} · 体感 ${esc(w.current.feelsLike)}°C · 湿度 ${esc(w.current.humidity ?? "-")}% · 风速 ${esc(w.current.windKmh ?? "-")} km/h</div>
                  ${
                    w.airQuality
                      ? `<div class="aqi-pill-row">
                          <span class="aqi-pill">AQI ${esc(w.airQuality.aqi)} ${esc(w.airQuality.level)}</span>
                          ${w.airQuality.pm25 != null ? `<span class="aqi-pill">PM2.5 ${esc(w.airQuality.pm25)}</span>` : ""}
                          ${w.airQuality.uv != null ? `<span class="aqi-pill">UV ${esc(w.airQuality.uv)}</span>` : ""}
                        </div>`
                      : ""
                  }
                </div>
              </div>
            </div>
            <div class="weather-advice"><strong>出行建议：</strong>${esc(w.advice)}</div>
            <div class="forecast-strip">
              ${(w.daily || [])
                .map(
                  (d, idx) => `
                <div class="forecast-day">
                  <div>${esc(shortDayLabel(d.date, idx))} · ${esc(d.label)}</div>
                  <div class="f-temp">${esc(d.tMin)}° / ${esc(d.tMax)}°</div>
                  <div class="f-rain">降水 ${esc(d.precipProb)}%</div>
                </div>`
                )
                .join("")}
            </div>`;
        } else if (document.getElementById("weatherCardBody")) {
          document.getElementById("weatherCardBody").innerHTML =
            `<span style="color:var(--ink-muted);">当前离线或网络受限，暂未获取实时气象。</span>`;
        }
      }
    }

    // 2. Live FX Converter
    const fxBody = document.getElementById("fxCardBody");
    if (fxBody && geo.currencyCode && geo.currencyCode !== "CNY") {
      if (!cfg.enableFx) {
        fxBody.innerHTML = `<span style="color:var(--ink-muted);">已关闭实时汇率接口。</span>`;
      } else {
        const fx = await window.TravelApiConnectors.fetchFxRate(geo.currencyCode, "CNY");
        if (fx && document.getElementById("fxCardBody")) {
          const prov = document.getElementById("fxProviderLabel");
          if (prov) prov.textContent = fx.provider || "REAL-TIME FX";
          document.getElementById("fxCardBody").innerHTML = `
            <div class="fx-rate-line">1 ${esc(fx.base)} = ¥${esc(fx.rate)} CNY</div>
            <div class="fx-inverse">¥100 CNY ≈ ${(100 * fx.inverseRate).toFixed(1)} ${esc(fx.base)}</div>
            <div class="fx-calc-row">
              <div class="fx-input-group">
                <span>${esc(fx.base)}</span>
                <input type="number" id="fxInputBase" value="100" min="0" step="10" aria-label="${esc(fx.base)}" />
              </div>
              <span style="color:var(--ink-muted);">⇄</span>
              <div class="fx-input-group">
                <span>CNY</span>
                <input type="number" id="fxInputCny" value="${(100 * fx.rate).toFixed(2)}" min="0" step="10" aria-label="CNY" />
              </div>
            </div>
            <div class="fx-presets">
              <button class="fx-preset-btn" data-fx-val="50">50</button>
              <button class="fx-preset-btn" data-fx-val="100">100</button>
              <button class="fx-preset-btn" data-fx-val="300">300</button>
              <button class="fx-preset-btn" data-fx-val="1000">1000</button>
            </div>`;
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
          document.getElementById("fxCardBody").innerHTML = `<span style="color:var(--ink-muted);">暂未连接汇率接口。</span>`;
        }
      }
    }

    // 3. Wikipedia Summary
    const wikiBody = document.getElementById("wikiLiveBody");
    if (wikiBody) {
      if (!cfg.enableWiki) {
        wikiBody.innerHTML = `<span style="color:var(--ink-muted);">已关闭维基百科接口。</span>`;
      } else {
        const wiki = await window.TravelApiConnectors.fetchWikiSummary(guide.wikiQueries?.cityTitle || guide.name);
        if (wiki && document.getElementById("wikiLiveBody")) {
          document.getElementById("wikiLiveBody").innerHTML = `
            ${wiki.thumbnail ? `<img class="wiki-live-thumb lightbox-trigger" src="${esc(safeUrl(wiki.thumbnail))}" alt="${esc(wiki.title)}" data-caption="${esc(wiki.title)} · 中文维基百科" />` : ""}
            <div>${esc(wiki.extract.slice(0, 200))}${wiki.extract.length > 200 ? "…" : ""}</div>
            <a class="wiki-link" href="${esc(safeUrl(wiki.pageUrl))}" target="_blank" rel="noopener noreferrer">阅读完整词条 →</a>`;
          bindLightboxTriggers();
        } else if (document.getElementById("wikiLiveBody")) {
          document.getElementById("wikiLiveBody").innerHTML =
            `<span style="color:var(--ink-muted);">离线模式下暂未连接百科接口，正文内容可完整离线阅读。</span>`;
        }
      }
    }

    // 4. Live Reviews (Google Places / TripAdvisor)
    const liveRevStatus = document.getElementById("liveReviewsStatus");
    const extraLivePhotos = [];
    if (liveRevStatus) {
      const hasGoogle = window.TravelApiConnectors.hasProviderKey("googlePlacesKey");
      const hasTa = window.TravelApiConnectors.hasProviderKey("tripadvisorKey");

      if (!hasGoogle && !hasTa) {
        liveRevStatus.textContent = "已呈现多平台精选口碑；可在数据源面板配置 Google Places 或 TripAdvisor 密钥混排实时原声点评。";
      } else if (!pInfo.available) {
        liveRevStatus.textContent = "已检测到实时评论密钥，通过线上 yuyouji.app 或本地代理打开即可实时拉取。";
      } else {
        liveRevStatus.textContent = "正在通过边缘代理拉取实时游客点评…";
        const [gRes, tRes] = await Promise.all([
          window.TravelApiConnectors.fetchGooglePlacesLive(guide),
          window.TravelApiConnectors.fetchTripAdvisorLive(guide),
        ]);
        const merged = [...(gRes.reviews || []), ...(tRes.reviews || [])];
        extraLivePhotos.push(...(gRes.photos || []), ...(tRes.photos || []));
        state.liveReviewsByCity[guide.id] = merged;
        renderReviewsGrid(guide);
        if (document.getElementById("liveReviewsStatus")) {
          document.getElementById("liveReviewsStatus").textContent = merged.length
            ? `已实时融合 ${merged.length} 条平台原声点评`
            : "已连接实时评论接口，当前查询暂无新增返回。";
        }
      }
    }

    // 5. Live Gallery
    const grid = document.getElementById("liveGalleryGrid");
    const statusEl = document.getElementById("liveGalleryStatus");
    if (grid && statusEl) {
      const hasAnyPhotoSource =
        cfg.enableWiki ||
        window.TravelApiConnectors.hasProviderKey("unsplashKey") ||
        window.TravelApiConnectors.hasProviderKey("pexelsKey") ||
        extraLivePhotos.length > 0;

      if (!hasAnyPhotoSource) {
        statusEl.textContent = "未启用在线图库接口。";
        grid.innerHTML = `<div class="empty-live-box" style="grid-column:1/-1;">可在顶部「数据源」中启用 Wikimedia 实景或填入 Unsplash / Pexels Key。</div>`;
      } else {
        statusEl.textContent = `正在同步「${guide.name}」开源实景摄影…`;
        const { photos, errors } = await window.TravelApiConnectors.fetchDestinationGallery(guide);
        const allPhotos = [...extraLivePhotos, ...photos];
        if (!document.getElementById("liveGalleryGrid")) return;

        if (allPhotos.length) {
          const providers = [...new Set(allPhotos.map((p) => p.provider))].join(" · ");
          statusEl.textContent = `已同步 ${allPhotos.length} 张实景照片（${providers}）`;
          grid.innerHTML = allPhotos
            .map((p) => {
              const imgUrl = safeUrl(p.url);
              const srcUrl = safeUrl(p.sourceUrl);
              return `
                <div class="gallery-tile">
                  <img class="lightbox-trigger" src="${esc(imgUrl)}" alt="${esc(p.label)}" data-full="${esc(safeUrl(p.fullUrl) || imgUrl)}" data-caption="${esc(p.label)} · ${esc(p.credit)}" loading="lazy" onerror="this.closest('.gallery-tile').remove()" />
                  <div class="gallery-tile-meta">
                    <div class="gallery-tile-title">${esc(p.label)}</div>
                    <div class="gallery-tile-source">
                      <span>${esc(p.provider)}</span>
                      ${srcUrl ? `<a href="${esc(srcUrl)}" target="_blank" rel="noopener noreferrer">出处 ↗</a>` : ""}
                    </div>
                  </div>
                </div>`;
            })
            .join("");
          bindLightboxTriggers();
        } else {
          statusEl.textContent = errors[0] || "暂未获取到在线实景照片";
          grid.innerHTML = `<div class="empty-live-box" style="grid-column:1/-1;">未能连接至在线实景图接口（${esc(errors.join("；") || "离线或网络受限")}），本地精选图文不受影响。</div>`;
        }
      }
    }

    // 6. Optional Amap POI
    if (window.TravelApiConnectors.hasProviderKey("amapKey")) {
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

  function renderPlannedPreview(dest) {
    const main = document.getElementById("mainContent");
    const isMulti = dest.mode === "multi-day";
    main.innerHTML = `
      <section class="planned-preview">
        <span class="planned-seal">NO.${String(dest.order).padStart(2, "0")} · ${esc(dest.region)} · ${esc(dest.province)} · QUEUED</span>
        <h1>${esc(dest.name)}</h1>
        <p class="tagline">${esc(dest.tagline || "")}</p>
        <div class="planned-blueprint">
          <strong>编撰蓝图（${isMulti ? "大城市 · 三轮深度打磨" : "精选目的地 · 单轮完整成篇"}）</strong>
          ${
            isMulti
              ? `<ul>
                  <li><strong>Part 01</strong>：城市总览、历史时间轴、文化符号、片区格局与首批口碑。</li>
                  <li><strong>Part 02</strong>：扩充至 8–10 处核心地标与出片机位、3 条完整漫游动线。</li>
                  <li><strong>Part 03</strong>：扩充至 8–10 家地道老字号、住宿对比、全平台避坑口碑并归档完结。</li>
                </ul>`
              : `<ul>
                  <li><strong>单轮成篇</strong>：一次性完成人文历史、地标机位、地道食肆、漫游路线与多平台真实口碑。</li>
                </ul>`
          }
          <p style="margin:10px 0 0;color:var(--ink-muted);font-size:12px;">
            调度频率：${esc(manifest.strategy?.schedule || "每 5 小时自动迭代")}
          </p>
        </div>
        <button class="btn primary" id="backToLatestBtn">阅读最新已上线城市</button>
      </section>`;
    document.getElementById("backToLatestBtn")?.addEventListener("click", () => {
      const latest =
        manifest.destinations.find((d) => d.status === "in-progress") ||
        manifest.destinations.find((d) => d.status === "completed");
      if (latest) selectDestination(latest.id);
    });
  }

  async function renderOverviewView() {
    cleanupOverviewGlobe();
    const main = document.getElementById("mainContent");
    const s = manifest.stats;
    const changelog = manifest.changelog || [];
    const visitedIds = (() => {
      try {
        return JSON.parse(localStorage.getItem(VISITED_KEY) || "[]");
      } catch {
        return [];
      }
    })();

    const byRegion = {};
    (manifest.regions || []).forEach((r) => (byRegion[r] = []));
    manifest.destinations.forEach((d) => {
      if (!byRegion[d.region]) byRegion[d.region] = [];
      byRegion[d.region].push(d);
    });

    const featuredIds = ["hong-kong", "xian", "macau", "chengdu", "beijing", "shanghai", "lhasa", "kashgar"];
    let focusId =
      manifest.destinations.find((d) => d.status === "in-progress")?.id ||
      manifest.destinations.find((d) => d.status === "completed")?.id ||
      "hong-kong";

    main.innerHTML = `
      <section class="overview-hero">
        <span class="subapp-domain-pill">YUYOUJI.APP · EDITORIAL TRAVEL ATLAS</span>
        <h1>${esc(manifest.title || "瑜游记 · 山海行纪")}</h1>
        <p>${esc(manifest.strategy?.description || manifest.subtitle || "")}</p>
        <div class="stat-cards-row">
          <div class="stat-kpi">
            <div class="stat-kpi-num">${s.unlockedCount} / ${s.totalPlanned}</div>
            <div class="stat-kpi-label">已解锁目的地（完结 ${s.completedCount} · 连载 ${s.inProgressCount}）</div>
          </div>
          <div class="stat-kpi">
            <div class="stat-kpi-num">${s.totalLandmarks}</div>
            <div class="stat-kpi-label">收录地标与机位</div>
          </div>
          <div class="stat-kpi">
            <div class="stat-kpi-num">${s.totalFoods}</div>
            <div class="stat-kpi-label">收录地道食肆</div>
          </div>
          <div class="stat-kpi">
            <div class="stat-kpi-num">${s.totalReviews}</div>
            <div class="stat-kpi-label">多平台口碑归档</div>
          </div>
        </div>
      </section>

      <!-- Interactive 3D Oriental Globe Stage -->
      <section class="globe-stage-shell" aria-label="3D 山海地球与动态航线">
        <div class="globe-stage-bar">
          <div class="globe-stage-title">
            <strong>3D 山海地球与立体航线</strong>
            <span>THREE.JS WEBGL · 32 CITIES · DRAG &amp; CLICK</span>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn ghost btn-xs" id="ovGlobeResetBtn">重置中国视角</button>
            <button class="btn primary btn-xs" data-nav-sub="map">进入全屏 3D 舆图站 →</button>
          </div>
        </div>
        <div class="globe-grid">
          <div class="globe-viewport" id="overviewGlobeMount"></div>
          <div class="globe-side-rail">
            <div>
              <div class="section-kicker">FLY-TO COORDINATES</div>
              <div style="font-size:12.5px;color:var(--ink-muted);margin-bottom:10px;">点击城市名，镜头平滑飞落至对应坐标并预览专题：</div>
              <div class="globe-quick-cities">
                ${featuredIds
                  .map((id) => manifest.destinations.find((d) => d.id === id))
                  .filter(Boolean)
                  .map(
                    (d) =>
                      `<button class="filter-pill ${d.id === focusId ? "active" : ""}" data-globe-fly="${esc(d.id)}">${esc(d.name)}</button>`
                  )
                  .join("")}
              </div>
            </div>
            <div id="overviewGlobeInspector"></div>
          </div>
        </div>
      </section>

      <div id="discoverStudioMount"></div>

      <section class="guide-section">
        <div class="section-header">
          <div>
            <div class="section-kicker">SUBDOMAIN MATRIX</div>
            <h2>瑜游记 · 多级域名索引</h2>
          </div>
        </div>
        <div class="subdomain-matrix">
          <button class="subdomain-tile" data-nav-sub="map">
            <span class="subdomain-host">map.yuyouji.app</span>
            <strong>3D 舆图与足迹海报</strong>
            <span>三维航线球仪、平面地图与足迹点亮</span>
          </button>
          <button class="subdomain-tile" data-nav-sub="food">
            <span class="subdomain-host">food.yuyouji.app</span>
            <strong>寻味食志图鉴</strong>
            <span>跨城老字号检索与想吃/已吃清单</span>
          </button>
          <button class="subdomain-tile" data-nav-sub="plan">
            <span class="subdomain-host">plan.yuyouji.app</span>
            <strong>行程排期与预算台</strong>
            <span>多日动线、打包清单与多币种预算</span>
          </button>
          <button class="subdomain-tile" data-nav-sub="api">
            <span class="subdomain-host">api.yuyouji.app</span>
            <strong>开放数据 API 网关</strong>
            <span>攻略、寻味、气象与汇率 JSON 试调</span>
          </button>
          <button class="subdomain-tile" data-jump-city="hong-kong">
            <span class="subdomain-host">hk.yuyouji.app</span>
            <strong>香港直达专题</strong>
            <span>深度完结 3/3 · 9 地标与 10 食肆</span>
          </button>
          <button class="subdomain-tile" data-jump-city="xian">
            <span class="subdomain-host">xian.yuyouji.app</span>
            <strong>西安直达专题</strong>
            <span>十三朝古都连载专题，每 5 小时迭代</span>
          </button>
        </div>
      </section>

      <section class="guide-section">
        <div class="section-header">
          <div>
            <div class="section-kicker">ITERATION LOG</div>
            <h2>自动更新日志</h2>
          </div>
          <span style="font-family:var(--font-mono);font-size:11px;color:var(--ink-muted);">BUILT ${esc(s.builtAt)}</span>
        </div>
        <div class="changelog-list">
          ${changelog
            .map(
              (log) => `
            <div class="changelog-item">
              <div class="changelog-top">
                <div style="display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;">
                  <button class="changelog-city-btn" data-jump-city="${esc(log.cityId)}">${esc(log.cityName)}</button>
                  <span class="dest-region-tag">${esc(log.region || "")}</span>
                  <span class="dest-status-badge in-progress">${esc(log.stage || "")}</span>
                </div>
                <span class="changelog-date">${esc(log.date)}</span>
              </div>
              <p class="changelog-summary">${esc(log.summary)}</p>
              <div class="dish-tags">
                ${(log.addedSections || []).map((sec) => `<span class="dish-tag">${esc(sec)}</span>`).join("")}
              </div>
            </div>`
            )
            .join("")}
        </div>
      </section>

      <section class="guide-section">
        <div class="section-header">
          <div>
            <div class="section-kicker">REGIONAL ARCHIVE</div>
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
                  <span style="font-family:var(--font-mono);font-size:11px;color:var(--ink-muted);">${unlocked} / ${items.length}</span>
                </div>
                <div class="region-city-pills">
                  ${items
                    .map((d) => {
                      const cls = d.status === "completed" ? "completed" : d.status === "in-progress" ? "unlocked" : "";
                      const mark = d.status === "completed" ? "完结" : d.status === "in-progress" ? `${d.currentStage}/${d.totalStages}` : String(d.order).padStart(2, "0");
                      return `<button class="city-pill-btn ${cls}" data-jump-city="${esc(d.id)}"><span>${esc(d.name)}</span><span style="font-family:var(--font-mono);opacity:.7;font-size:10.5px;">${mark}</span></button>`;
                    })
                    .join("")}
                </div>
              </div>`;
            })
            .join("")}
        </div>
      </section>
    `;

    function renderOverviewGlobeCard(cityId) {
      focusId = cityId;
      const box = document.getElementById("overviewGlobeInspector");
      const d = manifest.destinations.find((x) => x.id === cityId);
      if (!box || !d) return;
      const g = guides[d.id];
      const img = safeUrl(g?.hero?.image);
      box.innerHTML = `
        <div class="map-inspector-card" style="border:none;border-top:1px solid var(--border);padding-top:14px;background:transparent;">
          ${img ? `<img class="inspector-hero" style="height:130px;margin-bottom:10px;" src="${esc(img)}" alt="${esc(d.name)}" />` : ""}
          <div class="inspector-badges">
            <span class="dest-region-tag">NO.${String(d.order).padStart(2, "0")} · ${esc(d.region)}</span>
            <span class="dest-status-badge ${d.status}">${d.status === "completed" ? "已完结" : d.status === "in-progress" ? `连载 ${d.currentStage}/${d.totalStages}` : "路线图"}</span>
          </div>
          <h3 style="margin:4px 0 4px;font-family:var(--font-serif);font-size:20px;">${esc(d.name)}</h3>
          <p class="inspector-tagline" style="margin:0 0 12px;">${esc(d.tagline || "")}</p>
          <button class="btn primary btn-sm" style="width:100%;" data-jump-city="${esc(d.id)}">${g ? `打开 ${esc(d.name)} 完整行纪` : `查看 ${esc(d.name)} 蓝图`}</button>
        </div>`;
      box.querySelector("[data-jump-city]")?.addEventListener("click", () => selectDestination(d.id));
      main.querySelectorAll("[data-globe-fly]").forEach((b) =>
        b.classList.toggle("active", b.dataset.globeFly === cityId)
      );
    }

    renderOverviewGlobeCard(focusId);

    const mountEl = document.getElementById("overviewGlobeMount");
    if (mountEl && window.TravelGlobe3D) {
      overviewGlobeCtrl = await window.TravelGlobe3D.mountGlobe(mountEl, {
        destinations: manifest.destinations,
        visitedIds,
        selectedId: focusId,
        onSelectCity: (cid) => renderOverviewGlobeCard(cid),
      });
      const hint = document.createElement("div");
      hint.className = "globe-overlay-hint";
      hint.textContent = "DRAG TO ROTATE · SCROLL TO ZOOM · CLICK BEACON";
      mountEl.appendChild(hint);
    }

    main.querySelectorAll("[data-globe-fly]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const cid = btn.dataset.globeFly;
        renderOverviewGlobeCard(cid);
        overviewGlobeCtrl?.flyToCity(cid);
      })
    );
    document.getElementById("ovGlobeResetBtn")?.addEventListener("click", () => overviewGlobeCtrl?.resetView());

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

  function renderBookmarksView() {
    const main = document.getElementById("mainContent");
    const bookmarks = getBookmarks();
    const notes = getNotesMap();
    const savedIds = [...new Set([...bookmarks, ...Object.keys(notes)])];

    if (!savedIds.length) {
      main.innerHTML = `
        <section class="planned-preview">
          <span class="planned-seal">PERSONAL JOURNAL</span>
          <h1>个人旅行手账暂为空白</h1>
          <p class="tagline">在任意城市页面点击「收藏本城」或写下出行笔记，系统将自动在此为你汇集归档。</p>
          <button class="btn primary" id="goExploreBtn">浏览城市行纪</button>
        </section>`;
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
            <div class="section-kicker">PERSONAL JOURNAL</div>
            <h2>已收藏城市与私人手账</h2>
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
                  ${img ? `<div class="place-media"><img src="${esc(img)}" alt="${esc(dest.name)}" /><span class="media-badge-tl">${esc(dest.region)}</span></div>` : ""}
                  <div class="place-body">
                    <div class="place-head">
                      <h3>${esc(dest.name)}</h3>
                      <div class="place-sub">${esc(dest.tagline || "")}</div>
                    </div>
                    ${notes[id] ? `<div class="where-box"><strong>手账备忘：</strong>${esc(notes[id])}</div>` : `<div class="tip-inline">暂未填写笔记</div>`}
                    <button class="btn primary btn-sm" data-jump-city="${esc(id)}" style="margin-top:auto;">打开城市专题</button>
                  </div>
                </div>`;
            })
            .join("")}
        </div>
      </section>`;
    main.querySelectorAll("[data-jump-city]").forEach((btn) =>
      btn.addEventListener("click", () => selectDestination(btn.dataset.jumpCity))
    );
  }

  function renderCurrentView() {
    cleanupOverviewGlobe();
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

    if (state.view === "overview") {
      document.title = "全集总览 · 瑜游记";
      renderOverviewView();
    } else if (state.view === "bookmarks") {
      document.title = "收藏与出行手账 · 瑜游记";
      renderBookmarksView();
    } else if (state.view === "map" && window.TravelSubapps) {
      document.title = "3D 卫星地球与山海舆图 · 瑜游记";
      window.TravelSubapps.renderMapSubapp(main, subCtx);
    } else if (state.view === "food" && window.TravelSubapps) {
      document.title = "跨城寻味榜单 · 瑜游记";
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
    if (history.replaceState) history.replaceState(null, "", `#${encodeURIComponent(cityId)}`);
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
    el.textContent = "Testing…";
    const res = await window.TravelApiConnectors.pingProvider(provider, readDraftApiConfig());
    el.className = `ping-result ${res.ok ? "ok" : "fail"}`;
    const latTxt = res.latencyMs ? ` · ${res.latencyMs}ms` : "";
    el.textContent = `[${res.ok ? "OK" : "ERR"}] ${res.message}${latTxt}`;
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
        ? `<strong>Cloudflare 边缘代理已连接</strong>（${esc(pInfo.server || "Cloudflare Pages Functions")}）：所有接口自动无跨域转发。${
            serverKeys.length ? ` 云端已生效：<code>${esc(serverKeys.join(", "))}</code>` : ""
          }`
        : `<strong>本地代理已连接</strong>（${esc(pInfo.server || "scripts/server.py")}）：全平台接口无跨域限制。${
            serverKeys.length ? ` 本地已加载：<code>${esc(serverKeys.join(", "))}</code>` : ""
          }`;
      syncBtn.hidden = isCloud;
    } else {
      banner.className = "proxy-banner static";
      banner.innerHTML =
        "<strong>当前为离线 / 纯静态直连模式</strong>：气象、空气质量、汇率及高德/Unsplash/Pexels 可直连；访问 <code>https://yuyouji.app</code> 可启用全套边缘代理。";
      syncBtn.hidden = true;
    }

    [
      ["amapKey", "badge-amapKey"],
      ["googlePlacesKey", "badge-googlePlacesKey"],
      ["tripadvisorKey", "badge-tripadvisorKey"],
    ].forEach(([keyName, elId]) => {
      const el = document.getElementById(elId);
      if (!el) return;
      const inServer = !!pInfo.configuredOnServer?.[keyName];
      const inLocal = !!(cfg[keyName] || "").trim();
      el.textContent = inServer ? "云端生效" : inLocal ? "本机已填" : "未配置";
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
      showToast("「瑜游记」已添加至主屏幕");
    });
    const syncOnlineStatus = () => {
      const banner = document.getElementById("offlineBanner");
      if (banner) banner.hidden = navigator.onLine !== false;
    };
    window.addEventListener("online", () => {
      syncOnlineStatus();
      showToast("网络已恢复");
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
      state.view = "overview";
      closeMobileSidebar();
      renderCurrentView();
    });
    document.getElementById("openOverviewBtn").addEventListener("click", () => {
      state.view = "overview";
      closeMobileSidebar();
      renderCurrentView();
    });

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

    document.getElementById("openApiModalBtn").addEventListener("click", openApiModal);
    document.getElementById("openApiModalFooterBtn").addEventListener("click", () => {
      closeMobileSidebar();
      openApiModal();
    });
    document.getElementById("closeApiModalBtn").addEventListener("click", closeApiModal);
    document.getElementById("apiModal").addEventListener("click", (e) => {
      if (e.target.id === "apiModal") closeApiModal();
    });
    document.getElementById("apiModal").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-ping-provider]");
      if (btn) runSinglePing(btn.dataset.pingProvider);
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
      showToast("数据源配置已更新");
      if (state.view === "guide" && guides[state.selectedId]) hydrateLiveApis(guides[state.selectedId], true);
    });

    document.getElementById("syncServerKeysBtn").addEventListener("click", async () => {
      const draft = readDraftApiConfig();
      window.TravelApiConnectors.saveConfig(draft);
      const res = await window.TravelApiConnectors.saveKeysToLocalServer(draft);
      if (res?.ok) {
        showToast("已同步写入 config/api_keys.local.json");
        openApiModal();
      } else {
        showToast(res?.message || "写入失败");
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
        showToast("已复制 Cloudflare 环境变量清单");
      } catch {
        showToast("复制失败");
      }
    });

    document.getElementById("resetApiConfigBtn").addEventListener("click", () => {
      window.TravelApiConnectors.resetConfig();
      updateApiStatusDot();
      closeApiModal();
      showToast("已恢复免 Key 默认配置");
      if (state.view === "guide" && guides[state.selectedId]) hydrateLiveApis(guides[state.selectedId], true);
    });

    // Editorial Day / Ink Night Theme Switcher (also refreshes 3D globe lighting!)
    const themeBtn = document.getElementById("themeToggleBtn");
    const applyTheme = (mode, rerender3d = false) => {
      const isDark = mode === "dark";
      document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
      if (themeBtn) themeBtn.innerHTML = icon(isDark ? "sun" : "moon");
      localStorage.setItem("yuyouji_theme_v1", isDark ? "dark" : "light");
      if (rerender3d && (state.view === "map" || state.view === "overview")) {
        renderCurrentView();
      }
    };
    applyTheme(localStorage.getItem("yuyouji_theme_v1") || "light", false);
    themeBtn?.addEventListener("click", () => {
      const cur = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
      applyTheme(cur, true);
      showToast(cur === "dark" ? "墨韵夜间模式" : "宣纸日间模式");
    });

    document.getElementById("printGuideBtn").addEventListener("click", () => window.print());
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
      if (tab === "directory") openMobileSidebar();
      else if (tab === "install") openInstallModal();
      else navigateToSubsite(tab);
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

  renderSidebarStats();
  renderRegionChips();
  updateApiStatusDot();
  setupPwaSupport();
  bindEvents();
  renderCurrentView();
})();
