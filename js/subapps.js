/**
 * 瑜游记 (yuyouji.app) · 多级域名子站功能模块
 * - map.yuyouji.app  : 中国大陆与港澳交互地图 + 我的旅行足迹点亮
 * - food.yuyouji.app : 跨城寻味美食图鉴 + 想吃/已打卡清单
 * - plan.yuyouji.app : 多日行程排期 + 智能打包清单 + 实时汇率预算计算器
 * - api.yuyouji.app  : 开放数据 API 网关与在线试调控制台
 */

(function () {
  const VISITED_KEY = "yuyouji_visited_cities_v1";
  const FOOD_STATE_KEY = "yuyouji_food_checklist_v1";
  const PLAN_STATE_KEY = "yuyouji_trip_plans_v1";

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
      const isNative = Boolean(window.Capacitor?.isNativePlatform?.() || window.SHANHAI_MOBILE_CONFIG);
      if (!isNative && /^https?:$/i.test(window.location.protocol) && /^(?:\.\/)?assets\//i.test(s)) {
        return `/${s.replace(/^\.?\//, "")}`;
      }
      return s;
    }
    return "";
  }

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJson(key, val) {
    localStorage.setItem(key, JSON.stringify(val));
  }

  // =========================================================================
  // 1. MAP SUBAPP (map.yuyouji.app)
  // =========================================================================
  let leafletLoadingPromise = null;
  let activeLeafletMap = null;
  let activeGlobeCtrl = null;

  function cleanupMapEngines() {
    if (activeLeafletMap) {
      try { activeLeafletMap.remove(); } catch {}
      activeLeafletMap = null;
    }
    if (activeGlobeCtrl) {
      try { activeGlobeCtrl.destroy(); } catch {}
      activeGlobeCtrl = null;
    }
  }

  function loadLeafletAssets() {
    if (window.L) return Promise.resolve(window.L);
    if (leafletLoadingPromise) return leafletLoadingPromise;
    leafletLoadingPromise = new Promise((resolve) => {
      const css = document.createElement("link");
      css.rel = "stylesheet";
      css.href = "https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css";
      document.head.appendChild(css);

      const script = document.createElement("script");
      script.src = "https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js";
      script.onload = () => resolve(window.L || null);
      script.onerror = () => resolve(null);
      document.head.appendChild(script);
    });
    return leafletLoadingPromise;
  }

  function renderSvgChinaAtlas(destinations, visitedSet, selectedId) {
    // Simple equirectangular projection covering China Mainland + HK/Macau (lng 73..136, lat 18..54)
    const minLng = 73, maxLng = 136, minLat = 17.5, maxLat = 54.5;
    const W = 760, H = 460;
    const project = (lat, lng) => {
      const x = ((lng - minLng) / (maxLng - minLng)) * (W - 60) + 30;
      const y = ((maxLat - lat) / (maxLat - minLat)) * (H - 50) + 25;
      return [Math.round(x), Math.round(y)];
    };

    const gridLines = [];
    for (let lng = 80; lng <= 130; lng += 10) {
      const [x] = project(35, lng);
      gridLines.push(`<line x1="${x}" y1="15" x2="${x}" y2="${H - 15}" stroke="#e4dccb" stroke-dasharray="3 4" />`);
    }
    for (let lat = 20; lat <= 50; lat += 10) {
      const [, y] = project(lat, 105);
      gridLines.push(`<line x1="20" y1="${y}" x2="${W - 20}" y2="${y}" stroke="#e4dccb" stroke-dasharray="3 4" />`);
    }

    const pins = destinations
      .filter((d) => d.geo && d.geo.lat && d.geo.lng)
      .map((d) => {
        const [cx, cy] = project(d.geo.lat, d.geo.lng);
        const isVisited = visitedSet.has(d.id);
        const isSelected = d.id === selectedId;
        const fill =
          d.status === "completed"
            ? "#245b52"
            : d.status === "in-progress"
            ? "#b33a2b"
            : isVisited
            ? "#b07a28"
            : "#a8a29e";
        const r = isSelected ? 9 : d.status !== "planned" ? 7 : 5;
        return `
          <g class="svg-city-pin" data-map-city="${esc(d.id)}" style="cursor:pointer;">
            ${isVisited ? `<circle cx="${cx}" cy="${cy}" r="${r + 4}" fill="none" stroke="#b07a28" stroke-width="2" />` : ""}
            <circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" stroke="#fffdf8" stroke-width="2" />
            <text x="${cx + r + 4}" y="${cy + 4}" font-size="${d.status !== "planned" || isSelected ? 12 : 10.5}" font-weight="${d.status !== "planned" || isSelected ? 700 : 500}" fill="#1c1917">${esc(d.name)}</text>
          </g>`;
      })
      .join("");

    return `
      <svg viewBox="0 0 ${W} ${H}" class="svg-fallback-map" role="img" aria-label="中国大陆与港澳坐标地图">
        <rect x="0" y="0" width="${W}" height="${H}" fill="#f4efe4" rx="12" />
        ${gridLines.join("")}
        <text x="26" y="34" font-size="11" fill="#78716c">中国大陆与港澳 ${destinations.length} 城经纬度交互坐标图（离线与弱网全兼容）</text>
        ${pins}
      </svg>`;
  }

  function renderMapSubapp(container, ctx) {
    cleanupMapEngines();
    const { manifest, guides, onOpenGuide, showToast } = ctx;
    const destinations = manifest.destinations || [];
    const visited = new Set(loadJson(VISITED_KEY, []));

    const mapState = {
      filter: "all", // all | unlocked | visited | unvisited
      region: "全部",
      tileMode: "globe3d", // globe3d | amap | carto | svg
      selectedId:
        destinations.find((d) => d.status === "in-progress")?.id ||
        destinations.find((d) => d.status === "completed")?.id ||
        destinations[0]?.id,
    };

    function getFiltered() {
      return destinations.filter((d) => {
        if (mapState.region !== "全部" && d.region !== mapState.region) return false;
        if (mapState.filter === "unlocked" && d.status === "planned") return false;
        if (mapState.filter === "visited" && !visited.has(d.id)) return false;
        if (mapState.filter === "unvisited" && visited.has(d.id)) return false;
        return true;
      });
    }

    function renderDetailDrawer() {
      const panel = document.getElementById("mapCityInspector");
      if (!panel) return;
      const d = destinations.find((x) => x.id === mapState.selectedId) || destinations[0];
      if (!d) return;
      const g = guides[d.id];
      const isVisited = visited.has(d.id);
      const heroImg = safeUrl(g?.hero?.image);
      const amapUrl = `https://www.amap.com/search?query=${encodeURIComponent(d.name)}`;

      panel.innerHTML = `
        <div class="map-inspector-card">
          ${heroImg ? `<img class="inspector-hero" src="${esc(heroImg)}" alt="${esc(d.name)}" />` : ""}
          <div class="inspector-body">
            <div class="inspector-badges">
              <span class="dest-region-tag">${esc(d.region)} · ${esc(d.province)}</span>
              <span class="dest-status-badge ${d.status}">${
                d.status === "completed" ? "✓ 已完结" : d.status === "in-progress" ? `连载 ${d.currentStage}/${d.totalStages}` : "路线图待解锁"
              }</span>
            </div>
            <h3>${esc(d.name)} ${g?.englishName ? `<small>${esc(g.englishName)}</small>` : ""}</h3>
            <p class="inspector-tagline">${esc(d.tagline || "")}</p>
            ${
              g
                ? `<div class="inspector-metrics">
                    <span>📍 ${(g.landmarks?.items || []).length} 打卡点</span>
                    <span>🍜 ${(g.foods?.items || []).length} 美食</span>
                    <span>💬 ${(g.reviews?.items || []).length} 口碑</span>
                  </div>`
                : `<div class="inspector-metrics"><span>📅 ${d.mode === "single-day" ? "1天成篇计划" : "3天深度计划"}</span><span>🧭 坐标 ${d.geo?.lat}, ${d.geo?.lng}</span></div>`
            }
            <div class="inspector-actions">
              <button class="btn ${isVisited ? "ghost" : "primary"}" id="toggleVisitedBtn">
                ${isVisited ? "✅ 已点亮足迹（点击取消）" : "👣 点亮「我去过这里」"}
              </button>
              <button class="btn primary" id="jumpCityGuideBtn">${g ? "📖 阅读完整攻略" : "📋 查看路线蓝图"}</button>
              <a class="btn ghost" style="text-align:center;text-decoration:none;" href="${esc(amapUrl)}" target="_blank" rel="noopener noreferrer">🧭 在高德地图打开 ↗</a>
            </div>
          </div>
        </div>`;

      document.getElementById("toggleVisitedBtn")?.addEventListener("click", () => {
        if (visited.has(d.id)) {
          visited.delete(d.id);
          showToast(`已取消点亮「${d.name}」`);
        } else {
          visited.add(d.id);
          showToast(`👣 已点亮旅行足迹：${d.name}！`);
        }
        saveJson(VISITED_KEY, [...visited]);
        renderWholeMap();
      });

      document.getElementById("jumpCityGuideBtn")?.addEventListener("click", () => onOpenGuide(d.id));
    }

    async function mountInteractiveMap() {
      const stage = document.getElementById("mapCanvasStage");
      if (!stage) return;
      cleanupMapEngines();
      const filtered = getFiltered();

      if (mapState.tileMode === "globe3d" && window.TravelGlobe3D) {
        stage.classList.add("globe-space");
        stage.innerHTML = "";
        activeGlobeCtrl = await window.TravelGlobe3D.mountGlobe(stage, {
          destinations: filtered,
          visitedIds: [...visited],
          selectedId: mapState.selectedId,
          onSelectCity: (cityId) => {
            mapState.selectedId = cityId;
            renderDetailDrawer();
          },
        });
        const hint = document.createElement("div");
        hint.className = "globe-overlay-hint";
        hint.textContent = "拖拽旋转 3D 地球 · 滚轮缩放 · 点击城市标签飞镜定位";
        stage.appendChild(hint);
        return;
      }

      stage.classList.remove("globe-space");

      if (mapState.tileMode === "svg") {
        stage.innerHTML = renderSvgChinaAtlas(filtered, visited, mapState.selectedId);
        stage.querySelectorAll("[data-map-city]").forEach((el) => {
          el.addEventListener("click", () => {
            mapState.selectedId = el.dataset.mapCity;
            renderDetailDrawer();
            mountInteractiveMap();
          });
        });
        return;
      }

      const L = await loadLeafletAssets();
      if (!L || !document.getElementById("mapCanvasStage")) {
        stage.innerHTML = renderSvgChinaAtlas(filtered, visited, mapState.selectedId);
        stage.querySelectorAll("[data-map-city]").forEach((el) => {
          el.addEventListener("click", () => {
            mapState.selectedId = el.dataset.mapCity;
            renderDetailDrawer();
          });
        });
        return;
      }

      stage.innerHTML = '<div id="leafletMapMount" style="width:100%;height:100%;border-radius:12px;"></div>';
      const selectedDest = destinations.find((d) => d.id === mapState.selectedId);
      const center = selectedDest?.geo ? [selectedDest.geo.lat, selectedDest.geo.lng] : [31.5, 108.5];
      const map = L.map("leafletMapMount", { zoomControl: true, scrollWheelZoom: true }).setView(center, 4);
      activeLeafletMap = map;

      const tileUrl =
        mapState.tileMode === "amap"
          ? "https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}"
          : "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png";
      const tileOpts =
        mapState.tileMode === "amap"
          ? { subdomains: ["1", "2", "3", "4"], maxZoom: 18, attribution: "&copy; 高德地图" }
          : { subdomains: "abcd", maxZoom: 19, attribution: "&copy; OpenStreetMap &copy; CARTO" };

      L.tileLayer(tileUrl, tileOpts).addTo(map);

      filtered.forEach((d) => {
        if (!d.geo?.lat || !d.geo?.lng) return;
        const isVisited = visited.has(d.id);
        const isSel = d.id === mapState.selectedId;
        const color =
          d.status === "completed"
            ? "#245b52"
            : d.status === "in-progress"
            ? "#b33a2b"
            : isVisited
            ? "#b07a28"
            : "#78716c";

        const marker = L.circleMarker([d.geo.lat, d.geo.lng], {
          radius: isSel ? 11 : d.status !== "planned" ? 9 : 6,
          fillColor: color,
          color: isVisited ? "#f5c542" : "#fffdf8",
          weight: isVisited ? 3 : 2,
          fillOpacity: 0.94,
        }).addTo(map);

        marker.bindTooltip(`${d.name}${isVisited ? " 👣" : ""}`, {
          direction: "top",
          offset: [0, -6],
        });
        marker.on("click", () => {
          mapState.selectedId = d.id;
          renderDetailDrawer();
          map.flyTo([d.geo.lat, d.geo.lng], Math.max(map.getZoom(), 6), { duration: 0.6 });
        });
      });
    }

    function renderWholeMap() {
      const visitedCount = visited.size;
      const visitedProvinces = new Set(
        destinations.filter((d) => visited.has(d.id)).map((d) => d.province)
      ).size;
      const unlockedCount = destinations.filter((d) => d.status !== "planned").length;
      const pct = destinations.length ? Math.round((visitedCount / destinations.length) * 100) : 0;

      container.innerHTML = `
        <section class="subapp-hero map-hero">
          <div>
            <span class="subapp-domain-pill">map.yuyouji.app</span>
            <h1>瑜游记 · 中国与港澳互动旅行地图</h1>
            <p>一图纵览 ${destinations.length} 座中国大陆与港澳目的地进度，点亮你亲身走过的城市足迹，一键直达深度攻略与导航。</p>
          </div>
          <div class="subapp-kpis">
            <div class="stat-kpi">
              <div class="stat-kpi-num">${visitedCount} / ${destinations.length}</div>
              <div class="stat-kpi-label">已点亮足迹（${pct}%）</div>
            </div>
            <div class="stat-kpi">
              <div class="stat-kpi-num">${visitedProvinces}</div>
              <div class="stat-kpi-label">已解锁省级行政区</div>
            </div>
            <div class="stat-kpi">
              <div class="stat-kpi-num">${unlockedCount}</div>
              <div class="stat-kpi-label">攻略已上线城市</div>
            </div>
          </div>
        </section>

        <div class="subapp-toolbar">
          <div class="filter-row" style="margin:0;">
            ${[
              ["all", `全部 ${destinations.length} 城`],
              ["unlocked", "已上线攻略"],
              ["visited", `我已点亮 (${visitedCount})`],
              ["unvisited", "尚未去过"],
            ]
              .map(
                ([k, label]) =>
                  `<button class="filter-pill ${mapState.filter === k ? "active" : ""}" data-mfilter="${k}">${label}</button>`
              )
              .join("")}
          </div>
          <div class="filter-row" style="margin:0;">
            ${[
              ["globe3d", "🌍 3D 卫星地球"],
              ["amap", "🇨🇳 高德中文底图"],
              ["carto", "🌐 国际底图"],
              ["svg", "✈️ 离线矢量图"],
            ]
              .map(
                ([k, label]) =>
                  `<button class="filter-pill ${mapState.tileMode === k ? "active" : ""}" data-mtile="${k}">${label}</button>`
              )
              .join("")}
          </div>
        </div>

        <div class="map-workspace">
          <div class="map-stage-box">
            <div id="mapCanvasStage" class="map-canvas-stage">正在加载交互地图…</div>
            <div class="map-legend">
              <span><i style="background:#245b52;"></i>攻略已完结</span>
              <span><i style="background:#b33a2b;"></i>连载更新中</span>
              <span><i style="background:#78716c;"></i>路线图待解锁</span>
              <span><i style="background:#b07a28;border:2px solid #f5c542;"></i>我已点亮足迹</span>
            </div>
          </div>
          <aside id="mapCityInspector" class="map-inspector"></aside>
        </div>

        <section class="guide-section" style="margin-top:32px;">
          <div class="section-header">
            <div>
              <div class="section-kicker">FOOTPRINT CHECKLIST &amp; POSTER</div>
              <h2>快速点亮我的中国与港澳旅行足迹</h2>
            </div>
            <button class="btn primary btn-sm" id="generatePosterBtn">🎨 生成我的足迹海报 PNG</button>
          </div>
          <div id="posterPreviewBox" class="poster-preview-box" hidden></div>
          <div class="footprint-grid">
            ${destinations
              .map((d) => {
                const isV = visited.has(d.id);
                return `
                  <button class="footprint-chip ${isV ? "visited" : ""} ${d.id === mapState.selectedId ? "selected" : ""}" data-fp-toggle="${esc(d.id)}">
                    <span>${isV ? "👣" : "○"} <strong>${esc(d.name)}</strong></span>
                    <small>${esc(d.region)}</small>
                  </button>`;
              })
              .join("")}
          </div>
        </section>
      `;

      container.querySelectorAll("[data-mfilter]").forEach((btn) => {
        btn.addEventListener("click", () => {
          mapState.filter = btn.dataset.mfilter;
          renderWholeMap();
        });
      });
      container.querySelectorAll("[data-mtile]").forEach((btn) => {
        btn.addEventListener("click", () => {
          mapState.tileMode = btn.dataset.mtile;
          renderWholeMap();
        });
      });
      container.querySelectorAll("[data-fp-toggle]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const id = btn.dataset.fpToggle;
          mapState.selectedId = id;
          if (visited.has(id)) visited.delete(id);
          else visited.add(id);
          saveJson(VISITED_KEY, [...visited]);
          renderWholeMap();
        });
      });

      document.getElementById("generatePosterBtn")?.addEventListener("click", () => {
        if (!window.TravelInteractive) return;
        const dataUrl = window.TravelInteractive.generateFootprintPoster(manifest, [...visited]);
        const box = document.getElementById("posterPreviewBox");
        if (box) {
          box.hidden = false;
          box.innerHTML = `
            <div class="poster-preview-inner">
              <img src="${dataUrl}" alt="瑜游记旅行足迹海报" />
              <div class="poster-preview-actions">
                <h4>🎨 你的专属「瑜游记」山海足迹海报（1080×1440 高清 PNG）</h4>
                <p>可直接保存发朋友圈或小红书，点亮更多城市后可随时重新生成！</p>
                <div style="display:flex;gap:8px;flex-wrap:wrap;">
                  <a class="btn primary" style="text-decoration:none;" href="${dataUrl}" download="yuyouji-footprint-${new Date().toISOString().slice(0, 10)}.png">📥 下载高清 PNG 海报</a>
                  <button class="btn ghost" id="closePosterPreviewBtn">收起预览</button>
                </div>
              </div>
            </div>`;
          document.getElementById("closePosterPreviewBtn")?.addEventListener("click", () => {
            box.hidden = true;
          });
        }
        showToast("🎨 已生成高清足迹分享海报！");
      });

      renderDetailDrawer();
      mountInteractiveMap();
    }

    renderWholeMap();
  }

  // =========================================================================
  // 2. FOOD SUBAPP (food.yuyouji.app)
  // =========================================================================
  function renderFoodSubapp(container, ctx) {
    const { manifest, guides, onOpenGuide, showToast, bindLightboxTriggers } = ctx;
    const foodChecks = loadJson(FOOD_STATE_KEY, {}); // { "cityId::name": "want" | "eaten" }

    const allFoods = [];
    (manifest.destinations || []).forEach((d) => {
      const g = guides[d.id];
      if (!g) return;
      (g.foods?.items || []).forEach((item) => {
        allFoods.push({
          key: `${d.id}::${item.name}`,
          cityId: d.id,
          cityName: g.name,
          region: g.region,
          ...item,
        });
      });
    });

    const fState = {
      city: "全部城市",
      bucket: "all", // all | want | eaten
      query: "",
    };

    const cityNames = ["全部城市", ...new Set(allFoods.map((f) => f.cityName))];

    function render() {
      const wantCount = allFoods.filter((f) => foodChecks[f.key] === "want").length;
      const eatenCount = allFoods.filter((f) => foodChecks[f.key] === "eaten").length;

      const filtered = allFoods.filter((f) => {
        if (fState.city !== "全部城市" && f.cityName !== fState.city) return false;
        if (fState.bucket === "want" && foodChecks[f.key] !== "want") return false;
        if (fState.bucket === "eaten" && foodChecks[f.key] !== "eaten") return false;
        if (fState.query) {
          const hay = `${f.name} ${f.cityName} ${f.type} ${f.district} ${(f.mustOrder || []).join(" ")} ${f.description}`.toLowerCase();
          if (!hay.includes(fState.query.toLowerCase())) return false;
        }
        return true;
      });

      container.innerHTML = `
        <section class="subapp-hero food-hero">
          <div>
            <span class="subapp-domain-pill">food.yuyouji.app</span>
            <h1>瑜游记 · 中国与港澳寻味美食图鉴</h1>
            <p>跨城聚合每日攻略中的口碑老字号、茶餐厅、面家与地道小吃；标记你的「想吃清单」与「已吃打卡」，吃遍大江南北。</p>
          </div>
          <div class="subapp-kpis">
            <div class="stat-kpi">
              <div class="stat-kpi-num">${allFoods.length}</div>
              <div class="stat-kpi-label">已收录精选口碑店</div>
            </div>
            <div class="stat-kpi">
              <div class="stat-kpi-num">${wantCount}</div>
              <div class="stat-kpi-label">⭐ 我的想吃清单</div>
            </div>
            <div class="stat-kpi">
              <div class="stat-kpi-num">${eatenCount}</div>
              <div class="stat-kpi-label">✅ 已打卡吃过</div>
            </div>
          </div>
        </section>

        <div class="subapp-toolbar">
          <div class="filter-row" style="margin:0;">
            ${cityNames
              .map(
                (c) =>
                  `<button class="filter-pill ${fState.city === c ? "active" : ""}" data-fcity="${esc(c)}">${esc(c)}</button>`
              )
              .join("")}
          </div>
          <div class="filter-row" style="margin:0;">
            ${[
              ["all", "全部"],
              ["want", `⭐ 想吃 (${wantCount})`],
              ["eaten", `✅ 已吃 (${eatenCount})`],
            ]
              .map(
                ([k, label]) =>
                  `<button class="filter-pill ${fState.bucket === k ? "active" : ""}" data-fbucket="${k}">${label}</button>`
              )
              .join("")}
          </div>
          <input type="search" id="foodSearchInput" class="api-input" style="max-width:260px;margin:0;" placeholder="搜店名、菜品（如烧鹅、肉夹馍）…" value="${esc(fState.query)}" />
        </div>

        ${
          !filtered.length
            ? `<div class="empty-live-box">当前筛选条件下暂无店铺，试试切换城市或清空搜索词。</div>`
            : `<div class="cards-grid">
                ${filtered
                  .map((food) => {
                    const img = safeUrl(food.image);
                    const status = foodChecks[food.key] || "";
                    const q = encodeURIComponent(`${food.cityName} ${food.name}`);
                    return `
                      <div class="place-card">
                        <div class="place-media">
                          ${img ? `<img class="lightbox-trigger" loading="lazy" decoding="async" src="${esc(img)}" alt="${esc(food.name)}" data-caption="${esc(food.cityName)} · ${esc(food.name)}" />` : ""}
                          <span class="media-badge-tl">${esc(food.cityName)} · ${esc(food.type || "美食")}</span>
                          ${food.avgPrice ? `<span class="media-badge-tr">${esc(food.avgPrice)}</span>` : ""}
                        </div>
                        <div class="place-body">
                          <div class="place-head">
                            <h3>${esc(food.name)}</h3>
                            <div class="place-sub">📍 ${esc(food.cityName)} · ${esc(food.district || "")}</div>
                          </div>
                          <div class="dish-tags">
                            ${(food.mustOrder || []).map((d) => `<span class="dish-tag">必点 · ${esc(d)}</span>`).join("")}
                          </div>
                          <p class="place-desc">${esc(food.description || "")}</p>
                          ${food.localVerdict ? `<div class="verdict-box"><strong>真实口碑：</strong>${esc(food.localVerdict)}</div>` : ""}
                          ${food.tip ? `<div class="tip-inline">💡 ${esc(food.tip)}</div>` : ""}
                          <div class="food-action-row">
                            <button class="btn ${status === "want" ? "primary" : "ghost"} btn-xs" data-fmark="${esc(food.key)}" data-fval="want">
                              ${status === "want" ? "⭐ 已在想吃" : "☆ 加入想吃"}
                            </button>
                            <button class="btn ${status === "eaten" ? "primary" : "ghost"} btn-xs" data-fmark="${esc(food.key)}" data-fval="eaten">
                              ${status === "eaten" ? "✅ 已吃过" : "○ 打卡吃过"}
                            </button>
                            <button class="btn ghost btn-xs" data-fgoto="${esc(food.cityId)}">看${esc(food.cityName)}攻略</button>
                          </div>
                          <div class="card-platform-links">
                            <a class="ext-chip-link" href="https://www.xiaohongshu.com/search_result?keyword=${q}" target="_blank" rel="noopener noreferrer">小红书 ↗</a>
                            ${
                              food.region === "港澳"
                                ? `<a class="ext-chip-link" href="https://www.openrice.com/zh/hongkong/restaurants?what=${encodeURIComponent(food.name)}" target="_blank" rel="noopener noreferrer">OpenRice ↗</a>`
                                : ""
                            }
                            <a class="ext-chip-link" href="https://www.amap.com/search?query=${q}" target="_blank" rel="noopener noreferrer">高德导航 ↗</a>
                          </div>
                        </div>
                      </div>`;
                  })
                  .join("")}
              </div>`
        }
      `;

      container.querySelectorAll("[data-fcity]").forEach((btn) =>
        btn.addEventListener("click", () => {
          fState.city = btn.dataset.fcity;
          render();
        })
      );
      container.querySelectorAll("[data-fbucket]").forEach((btn) =>
        btn.addEventListener("click", () => {
          fState.bucket = btn.dataset.fbucket;
          render();
        })
      );
      const inp = document.getElementById("foodSearchInput");
      inp?.addEventListener("input", () => {
        fState.query = inp.value.trim();
        render();
        const fresh = document.getElementById("foodSearchInput");
        fresh?.focus();
        fresh?.setSelectionRange(fresh.value.length, fresh.value.length);
      });
      container.querySelectorAll("[data-fmark]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const key = btn.dataset.fmark;
          const val = btn.dataset.fval;
          if (foodChecks[key] === val) {
            delete foodChecks[key];
            showToast("已取消标记");
          } else {
            foodChecks[key] = val;
            showToast(val === "want" ? "⭐ 已加入想吃清单" : "✅ 已打卡吃过！");
          }
          saveJson(FOOD_STATE_KEY, foodChecks);
          render();
        });
      });
      container.querySelectorAll("[data-fgoto]").forEach((btn) =>
        btn.addEventListener("click", () => onOpenGuide(btn.dataset.fgoto))
      );
      bindLightboxTriggers();
    }

    render();
  }

  // =========================================================================
  // 3. PLANNER & BUDGET SUBAPP (plan.yuyouji.app)
  // =========================================================================
  function defaultPackingList(region) {
    if (region === "港澳") {
      return [
        { text: "港澳通行证 + 确认签注在有效期内", done: false },
        { text: "手机开通电子八达通 / 实体八达通", done: false },
        { text: "兑换 HK$300–500 港币现金（老字号与小巴备用）", done: false },
        { text: "英标三脚电源转换插头 + 充电宝", done: false },
        { text: "开通跨境流量包或港澳 eSIM", done: false },
        { text: "舒适防滑运动鞋（中上环斜坡日均两万步）", done: false },
        { text: "折叠晴雨伞 + 薄外套（商场与地铁冷气较足）", done: false },
      ];
    }
    return [
      { text: "中国居民身份证（高铁、酒店与博物馆实名核验）", done: false },
      { text: "提前预约热门博物馆门票（如陕历博、故宫等）", done: false },
      { text: "支付宝/微信开通当地地铁公交乘车码", done: false },
      { text: "舒适步行鞋 + 充电宝 + 折叠伞", done: false },
      { text: "学生证 / 优待证件（部分景区享门票折扣）", done: false },
    ];
  }

  function renderPlanSubapp(container, ctx) {
    const { manifest, guides, showToast } = ctx;
    const unlockedDests = (manifest.destinations || []).filter((d) => guides[d.id]);
    const savedPlans = loadJson(PLAN_STATE_KEY, {});

    let selectedCityId = unlockedDests[0]?.id || "hong-kong";
    let activeDay = 1;
    let liveRateCnyPerLocal = 1;

    function getOrInitPlan(cityId) {
      const g = guides[cityId];
      if (!savedPlans[cityId]) {
        const routes = g?.itineraries?.routes || [];
        const days = {};
        if (routes.length) {
          routes.slice(0, 3).forEach((r, idx) => {
            days[idx + 1] = (r.stops || []).map((s) => ({
              time: s.time || "10:00",
              place: s.place,
              note: s.detail || "",
              type: "路线推荐",
            }));
          });
        } else {
          days[1] = [];
        }
        savedPlans[cityId] = {
          numDays: Math.max(3, Object.keys(days).length),
          travelers: 2,
          days,
          budget: {
            transport: 1600,
            hotelPerNight: g?.region === "港澳" ? 900 : 450,
            foodPerDay: g?.region === "港澳" ? 350 : 200,
            tickets: 300,
            localTransit: 150,
            shopping: 500,
          },
          packing: defaultPackingList(g?.region || ""),
        };
        saveJson(PLAN_STATE_KEY, savedPlans);
      }
      return savedPlans[cityId];
    }

    async function refreshFxForCity(g) {
      const code = g?.geo?.currencyCode || "CNY";
      if (code === "CNY") {
        liveRateCnyPerLocal = 1;
        return;
      }
      const fx = await window.TravelApiConnectors.fetchFxRate(code, "CNY");
      liveRateCnyPerLocal = fx?.rate || (code === "HKD" ? 0.92 : 0.89);
      updateBudgetSummary();
    }

    function updateBudgetSummary() {
      const box = document.getElementById("budgetSummaryCard");
      if (!box) return;
      const g = guides[selectedCityId];
      const plan = getOrInitPlan(selectedCityId);
      const b = plan.budget;
      const nights = Math.max(0, plan.numDays - 1);
      const hotelTotal = (Number(b.hotelPerNight) || 0) * nights;
      const foodTotal = (Number(b.foodPerDay) || 0) * plan.numDays * plan.travelers;
      const perPersonVariable = (Number(b.transport) || 0) + (Number(b.tickets) || 0) + (Number(b.localTransit) || 0) + (Number(b.shopping) || 0);
      const grandTotalCny = hotelTotal + foodTotal + perPersonVariable * plan.travelers;
      const perPersonCny = Math.round(grandTotalCny / Math.max(1, plan.travelers));
      const code = g?.geo?.currencyCode || "CNY";
      const localEq = code !== "CNY" && liveRateCnyPerLocal ? Math.round(grandTotalCny / liveRateCnyPerLocal) : null;

      box.innerHTML = `
        <div class="budget-total-row">
          <div>
            <div class="budget-lbl">预估总花费（${plan.numDays} 天 ${nights} 晚 · ${plan.travelers} 人）</div>
            <div class="budget-big">¥${grandTotalCny.toLocaleString()} <small>CNY</small></div>
            ${localEq ? `<div class="budget-sub">约合 ${localEq.toLocaleString()} ${esc(code)}（实时参考汇率 1 ${esc(code)} ≈ ¥${liveRateCnyPerLocal}）</div>` : ""}
          </div>
          <div style="text-align:right;">
            <div class="budget-lbl">折合人均</div>
            <div class="budget-big" style="color:var(--jade);">¥${perPersonCny.toLocaleString()}</div>
          </div>
        </div>
      `;
    }

    function buildExportMarkdown() {
      const g = guides[selectedCityId];
      const plan = getOrInitPlan(selectedCityId);
      const lines = [
        `# 瑜游记行程单 · ${g.name}（${plan.numDays} 天 · ${plan.travelers} 人）`,
        "",
        `> 生成自 https://plan.yuyouji.app`,
        "",
      ];
      for (let d = 1; d <= plan.numDays; d++) {
        lines.push(`## Day ${d}`);
        const stops = plan.days[d] || [];
        if (!stops.length) lines.push("- 自由探索 / 尚未安排");
        stops.forEach((s) => lines.push(`- **${s.time}** ${s.place}${s.note ? ` — ${s.note}` : ""}`));
        lines.push("");
      }
      lines.push("## 行前打包清单");
      (plan.packing || []).forEach((p) => lines.push(`- [${p.done ? "x" : " "}] ${p.text}`));
      return lines.join("\n");
    }

    function render() {
      const g = guides[selectedCityId];
      if (!g) return;
      const plan = getOrInitPlan(selectedCityId);
      if (activeDay > plan.numDays) activeDay = 1;
      const dayStops = plan.days[activeDay] || [];
      const donePack = (plan.packing || []).filter((p) => p.done).length;

      container.innerHTML = `
        <section class="subapp-hero plan-hero">
          <div>
            <span class="subapp-domain-pill">plan.yuyouji.app</span>
            <h1>瑜游记 · 行程排期与预算工作台</h1>
            <p>直接调用攻略库中的真实打卡点与地道美食排期，配套多币种实时汇率预算估算与行前清单，自动保存并支持一键导出。</p>
          </div>
          <div class="plan-top-controls">
            <label>目的地
              <select id="planCitySelect" class="plan-select">
                ${unlockedDests.map((d) => `<option value="${esc(d.id)}" ${d.id === selectedCityId ? "selected" : ""}>${esc(d.name)}（${esc(d.region)}）</option>`).join("")}
              </select>
            </label>
            <label>天数
              <select id="planDaysSelect" class="plan-select">
                ${[1, 2, 3, 4, 5].map((n) => `<option value="${n}" ${n === plan.numDays ? "selected" : ""}>${n} 天</option>`).join("")}
              </select>
            </label>
            <label>同行人数
              <select id="planTravelersSelect" class="plan-select">
                ${[1, 2, 3, 4, 5, 6].map((n) => `<option value="${n}" ${n === plan.travelers ? "selected" : ""}>${n} 人</option>`).join("")}
              </select>
            </label>
          </div>
        </section>

        <div class="subapp-toolbar">
          <div class="filter-row" style="margin:0;">
            ${Array.from({ length: plan.numDays }, (_, i) => i + 1)
              .map(
                (d) =>
                  `<button class="filter-pill ${activeDay === d ? "active" : ""}" data-pday="${d}">Day ${d} (${(plan.days[d] || []).length})</button>`
              )
              .join("")}
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn ghost btn-sm" id="copyPlanMdBtn">📋 复制 Markdown 行程单</button>
            <button class="btn primary btn-sm" id="printPlanBtn">🖨️ 导出 PDF 行程单</button>
          </div>
        </div>

        <div class="plan-grid">
          <!-- Left: Active Day Schedule -->
          <div class="plan-card">
            <div class="plan-card-head">
              <h3>📅 ${esc(g.name)} · Day ${activeDay} 行程安排</h3>
              <button class="btn ghost btn-xs" id="clearDayBtn">清空当日</button>
            </div>

            <div class="plan-stops-list">
              ${
                !dayStops.length
                  ? `<div class="empty-live-box" style="padding:20px;">今天还没有安排，点击右侧打卡点/美食一键加入，或在下方手动添加。</div>`
                  : dayStops
                      .map(
                        (s, idx) => `
                    <div class="plan-stop-row">
                      <span class="stop-time">${esc(s.time)}</span>
                      <div class="plan-stop-info">
                        <strong>${esc(s.place)}</strong>
                        ${s.note ? `<p>${esc(s.note)}</p>` : ""}
                      </div>
                      <button class="icon-btn" style="width:28px;height:28px;font-size:12px;" data-del-stop="${idx}" title="移除">✕</button>
                    </div>`
                      )
                      .join("")
              }
            </div>

            <form class="plan-add-form" id="customStopForm">
              <input type="text" id="customStopTime" class="api-input" style="width:88px;margin:0;" value="14:00" placeholder="时间" />
              <input type="text" id="customStopPlace" class="api-input" style="flex:1;margin:0;" placeholder="手动添加航班、酒店或自定义去处…" required />
              <button type="submit" class="btn primary btn-sm">+ 加入</button>
            </form>
          </div>

          <!-- Right: Pick from City Guide Library -->
          <div class="plan-card">
            <div class="plan-card-head">
              <h3>✨ 从「${esc(g.name)}」攻略库一键加入 Day ${activeDay}</h3>
            </div>
            <div class="picker-group-label">📍 核心打卡点</div>
            <div class="picker-chips">
              ${(g.landmarks?.items || [])
                .map(
                  (lm) =>
                    `<button class="picker-chip" data-quick-add-place="${esc(lm.name)}" data-quick-add-note="${esc(lm.district || "")} · 建议 ${esc(lm.recommendedDuration || "")}">+ ${esc(lm.name)}</button>`
                )
                .join("")}
            </div>
            <div class="picker-group-label" style="margin-top:14px;">🍜 地道美食老店</div>
            <div class="picker-chips">
              ${(g.foods?.items || [])
                .map(
                  (fd) =>
                    `<button class="picker-chip food" data-quick-add-place="${esc(fd.name)}" data-quick-add-note="${esc(fd.avgPrice || "")} · 必点：${esc((fd.mustOrder || []).slice(0, 2).join("、"))}">+ ${esc(fd.name)}</button>`
                )
                .join("")}
            </div>
          </div>
        </div>

        <!-- Bottom: Budget Calculator + Packing Checklist -->
        <div class="plan-grid" style="margin-top:20px;">
          <div class="plan-card">
            <div class="plan-card-head">
              <h3>💰 预算估算与实时汇率换算</h3>
            </div>
            <div id="budgetSummaryCard" class="budget-summary-box"></div>
            <div class="budget-inputs-grid">
              <label>往返机票/高铁（元/人）<input type="number" data-budget="transport" class="api-input" value="${plan.budget.transport}" /></label>
              <label>住宿标准（元/晚）<input type="number" data-budget="hotelPerNight" class="api-input" value="${plan.budget.hotelPerNight}" /></label>
              <label>每日餐饮（元/人/天）<input type="number" data-budget="foodPerDay" class="api-input" value="${plan.budget.foodPerDay}" /></label>
              <label>门票与体验（元/人）<input type="number" data-budget="tickets" class="api-input" value="${plan.budget.tickets}" /></label>
              <label>市内交通（元/人）<input type="number" data-budget="localTransit" class="api-input" value="${plan.budget.localTransit}" /></label>
              <label>购物/伴手礼（元/人）<input type="number" data-budget="shopping" class="api-input" value="${plan.budget.shopping}" /></label>
            </div>
          </div>

          <div class="plan-card">
            <div class="plan-card-head">
              <h3>🎒 行前打包清单（${donePack}/${(plan.packing || []).length}）</h3>
            </div>
            <div class="packing-list">
              ${(plan.packing || [])
                .map(
                  (item, idx) => `
                <label class="packing-row ${item.done ? "done" : ""}">
                  <input type="checkbox" data-pack-idx="${idx}" ${item.done ? "checked" : ""} />
                  <span>${esc(item.text)}</span>
                </label>`
                )
                .join("")}
            </div>
            <form class="plan-add-form" id="addPackForm" style="margin-top:12px;">
              <input type="text" id="newPackInput" class="api-input" style="flex:1;margin:0;" placeholder="添加自定义必带物品…" required />
              <button type="submit" class="btn ghost btn-sm">+ 添加</button>
            </form>
          </div>
        </div>
      `;

      document.getElementById("planCitySelect")?.addEventListener("change", (e) => {
        selectedCityId = e.target.value;
        activeDay = 1;
        render();
        refreshFxForCity(guides[selectedCityId]);
      });
      document.getElementById("planDaysSelect")?.addEventListener("change", (e) => {
        plan.numDays = Number(e.target.value);
        saveJson(PLAN_STATE_KEY, savedPlans);
        render();
      });
      document.getElementById("planTravelersSelect")?.addEventListener("change", (e) => {
        plan.travelers = Number(e.target.value);
        saveJson(PLAN_STATE_KEY, savedPlans);
        updateBudgetSummary();
      });

      container.querySelectorAll("[data-pday]").forEach((btn) =>
        btn.addEventListener("click", () => {
          activeDay = Number(btn.dataset.pday);
          render();
        })
      );

      document.getElementById("clearDayBtn")?.addEventListener("click", () => {
        plan.days[activeDay] = [];
        saveJson(PLAN_STATE_KEY, savedPlans);
        render();
      });

      container.querySelectorAll("[data-del-stop]").forEach((btn) =>
        btn.addEventListener("click", () => {
          const idx = Number(btn.dataset.delStop);
          (plan.days[activeDay] || []).splice(idx, 1);
          saveJson(PLAN_STATE_KEY, savedPlans);
          render();
        })
      );

      document.getElementById("customStopForm")?.addEventListener("submit", (e) => {
        e.preventDefault();
        const time = document.getElementById("customStopTime").value.trim() || "12:00";
        const place = document.getElementById("customStopPlace").value.trim();
        if (!place) return;
        if (!plan.days[activeDay]) plan.days[activeDay] = [];
        plan.days[activeDay].push({ time, place, note: "" });
        saveJson(PLAN_STATE_KEY, savedPlans);
        render();
      });

      container.querySelectorAll("[data-quick-add-place]").forEach((btn) =>
        btn.addEventListener("click", () => {
          if (!plan.days[activeDay]) plan.days[activeDay] = [];
          const hour = 9 + Math.min(12, plan.days[activeDay].length * 2);
          plan.days[activeDay].push({
            time: `${String(hour).padStart(2, "0")}:00`,
            place: btn.dataset.quickAddPlace,
            note: btn.dataset.quickAddNote || "",
          });
          saveJson(PLAN_STATE_KEY, savedPlans);
          showToast(`已加入 Day ${activeDay}：${btn.dataset.quickAddPlace}`);
          render();
        })
      );

      container.querySelectorAll("[data-budget]").forEach((inp) =>
        inp.addEventListener("input", () => {
          plan.budget[inp.dataset.budget] = Number(inp.value) || 0;
          saveJson(PLAN_STATE_KEY, savedPlans);
          updateBudgetSummary();
        })
      );

      container.querySelectorAll("[data-pack-idx]").forEach((cb) =>
        cb.addEventListener("change", () => {
          const idx = Number(cb.dataset.packIdx);
          plan.packing[idx].done = cb.checked;
          saveJson(PLAN_STATE_KEY, savedPlans);
          render();
        })
      );

      document.getElementById("addPackForm")?.addEventListener("submit", (e) => {
        e.preventDefault();
        const txt = document.getElementById("newPackInput").value.trim();
        if (!txt) return;
        plan.packing.push({ text: txt, done: false });
        saveJson(PLAN_STATE_KEY, savedPlans);
        render();
      });

      document.getElementById("copyPlanMdBtn")?.addEventListener("click", async () => {
        const md = buildExportMarkdown();
        try {
          await navigator.clipboard.writeText(md);
          showToast("✅ 已复制 Markdown 行程单到剪贴板！");
        } catch {
          showToast("复制失败，请使用右侧导出 PDF");
        }
      });

      document.getElementById("printPlanBtn")?.addEventListener("click", () => window.print());

      updateBudgetSummary();
    }

    render();
    refreshFxForCity(guides[selectedCityId]);
  }

  // =========================================================================
  // 4. OPEN API PORTAL SUBAPP (api.yuyouji.app)
  // =========================================================================
  function renderApiSubapp(container, ctx) {
    const { manifest, openApiModal, showToast } = ctx;
    const cityCount = manifest?.stats?.unlockedCount || manifest?.destinations?.length || 32;
    const isApiSubdomain = window.location.hostname.toLowerCase() === "api.yuyouji.app";
    const apiBase = isApiSubdomain ? "https://api.yuyouji.app" : window.location.origin;

    const endpoints = [
      { id: "status", label: "服务健康状态", path: "/api/status", publicPath: "https://api.yuyouji.app/status", desc: "返回边缘代理运行状态、开放接口列表与服务端密钥就绪情况。" },
      { id: "guides", label: `全国 ${cityCount} 城总览与日志`, path: "/api/guides", publicPath: "https://api.yuyouji.app/guides", desc: "返回全站路线图、经纬度坐标、已上线状态与每日自动更新日志。" },
      { id: "hk", label: "香港完整攻略 JSON", path: "/api/guides/hong-kong", publicPath: "https://api.yuyouji.app/guides/hong-kong", desc: "结构化输出香港人文历史、9 处打卡机位、10 家美食与 10 组口碑。" },
      { id: "xian", label: "西安完整攻略 JSON", path: "/api/guides/xian", publicPath: "https://api.yuyouji.app/guides/xian", desc: "结构化输出西安完整攻略（10 处地标、10 家老字号与 10 组口碑），随每 5 小时自动化实时刷新。" },
      { id: "foods", label: "跨城寻味美食汇总", path: "/api/foods", publicPath: "https://api.yuyouji.app/foods", desc: "支持 ?city=hong-kong 筛选，返回全站老字号与必点菜品。" },
      { id: "landmarks", label: "全国打卡点与机位汇总", path: "/api/landmarks", publicPath: "https://api.yuyouji.app/landmarks", desc: "支持 ?city=xian 筛选，返回全站打卡点、门票与出片机位。" },
      { id: "weather", label: "实时天气与 5 日预报", path: "/api/weather?lat=22.3193&lng=114.1694", publicPath: "https://api.yuyouji.app/weather?lat=22.3193&lng=114.1694", desc: "代理 Open-Meteo 返回实时气温、未来 5 天预报与中文穿衣建议。" },
      { id: "fx", label: "港澳实时汇率接口", path: "/api/fx?base=HKD&target=CNY", publicPath: "https://api.yuyouji.app/fx?base=HKD&target=CNY", desc: "实时返回 HKD / MOP ⇄ CNY 双源汇率，自动缓存防限流。" },
    ];

    container.innerHTML = `
      <section class="subapp-hero api-hero">
        <div>
          <span class="subapp-domain-pill">api.yuyouji.app</span>
          <h1>瑜游记 · 开放数据 API 网关与监控台</h1>
          <p>为全站多级域名、未来原生 App 与微信小程序提供统一的高速边缘 JSON 接口（Cloudflare Pages Functions · 支持跨域 CORS）。</p>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;">
          <button class="btn primary" id="openKeyDrawerFromPortal">🔑 配置高德 / Google / TripAdvisor Key</button>
          <button class="btn ghost" style="background:rgba(255,253,248,.12);color:#fffdf8;border-color:rgba(255,253,248,.28);" id="runQuickHealthBtn">⚡ 测试核心接口</button>
        </div>
      </section>

      <section class="guide-section">
        <div class="section-header">
          <div>
            <div class="section-kicker">INTERACTIVE ENDPOINTS</div>
            <h2>开放接口列表与在线试调</h2>
          </div>
          <span style="font-size:12.5px;color:var(--ink-muted);">Base URL: <code>${esc(apiBase)}</code></span>
        </div>

        <div class="api-endpoints-list">
          ${endpoints
            .map(
              (ep) => `
            <div class="endpoint-card">
              <div class="endpoint-top">
                <div class="endpoint-meta">
                  <span class="http-badge">GET</span>
                  <strong>${esc(ep.label)}</strong>
                  <code class="endpoint-url">${esc(ep.publicPath)}</code>
                </div>
                <div style="display:flex;gap:6px;">
                  <button class="btn ghost btn-xs" data-copy-ep="${esc(ep.publicPath)}">复制</button>
                  <button class="btn primary btn-xs" data-try-ep="${esc(ep.id)}" data-try-path="${esc(ep.path)}">▶ 试调</button>
                </div>
              </div>
              <p class="endpoint-desc">${esc(ep.desc)}</p>
              <pre class="endpoint-output" id="ep-out-${esc(ep.id)}" hidden></pre>
            </div>`
            )
            .join("")}
        </div>
      </section>
    `;

    document.getElementById("openKeyDrawerFromPortal")?.addEventListener("click", openApiModal);

    async function invokeEndpoint(id, path) {
      const out = document.getElementById(`ep-out-${id}`);
      if (!out) return;
      out.hidden = false;
      out.textContent = "正在请求边缘接口…";
      const t0 = performance.now();
      try {
        const res = await fetch(path);
        const data = await res.json();
        const ms = Math.round(performance.now() - t0);
        const pretty = JSON.stringify(data, null, 2);
        out.textContent = `// HTTP ${res.status} · ${ms}ms\n${pretty.slice(0, 1600)}${pretty.length > 1600 ? "\n... (已截断预览，完整 JSON 请直接访问接口 URL)" : ""}`;
      } catch (err) {
        out.textContent = `// 请求失败：${err.message}\n// 提示：直接双击 file:// 打开时无 /api 路由，请通过 https://api.yuyouji.app 或 ./start.sh 访问`;
      }
    }

    container.querySelectorAll("[data-try-ep]").forEach((btn) =>
      btn.addEventListener("click", () => invokeEndpoint(btn.dataset.tryEp, btn.dataset.tryPath))
    );
    container.querySelectorAll("[data-copy-ep]").forEach((btn) =>
      btn.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(btn.dataset.copyEp);
          showToast("已复制接口地址");
        } catch {
          showToast(btn.dataset.copyEp);
        }
      })
    );
    document.getElementById("runQuickHealthBtn")?.addEventListener("click", () => {
      invokeEndpoint("status", "/api/status");
      invokeEndpoint("guides", "/api/guides");
    });
  }

  window.TravelSubapps = {
    renderMapSubapp,
    renderFoodSubapp,
    renderPlanSubapp,
    renderApiSubapp,
    cleanupMapEngines,
  };
})();
