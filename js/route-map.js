/**
 * 瑜游记 (yuyouji.app) · 精选主题路线交互式动线地图与自动巡游导览
 *
 * 能力：
 * - 在每座城市攻略「精选主题漫游路线」中展示真实可交互路线地图（支持高德中文底图 / 国际底图 / 离线矢量动线三模切换）
 * - 自动将每条路线的全部站点以「1 → 2 → 3…」序号连成动线轨迹，并实时计算相邻站直线距离
 * - 双向飞镜联动：点击右侧时间轴站点 → 地图平滑飞镜居中；点击地图标号 → 高亮对应站点并展示高德导航直达链接
 * - 「▶ 自动巡游导览」：每隔 2.2 秒自动沿 1→N 站平滑运镜巡游整条一日动线
 * - 「+ 导入整条路线」：一键将当前主题路线全部站点写入 plan.yuyouji.app 行程排期台
 */

(function () {
  let leafletPromise = null;

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function loadLeaflet() {
    if (window.L) return Promise.resolve(window.L);
    if (leafletPromise) return leafletPromise;
    leafletPromise = new Promise((resolve) => {
      if (!document.querySelector('link[href*="leaflet"]')) {
        const css = document.createElement("link");
        css.rel = "stylesheet";
        css.href = "https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css";
        document.head.appendChild(css);
      }
      const s = document.createElement("script");
      s.src = "https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js";
      s.onload = () => resolve(window.L || null);
      s.onerror = () => resolve(null);
      document.head.appendChild(s);
    });
    return leafletPromise;
  }

  function haversineKm(a, b) {
    if (!a || !b || a.lat == null || b.lat == null) return null;
    const R = 6371;
    const dLat = ((b.lat - a.lat) * Math.PI) / 180;
    const dLng = ((b.lng - a.lng) * Math.PI) / 180;
    const lat1 = (a.lat * Math.PI) / 180;
    const lat2 = (b.lat * Math.PI) / 180;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }

  function resolveStopCoords(route, cityGeo) {
    const baseLat = cityGeo?.lat || 31.23;
    const baseLng = cityGeo?.lng || 121.47;
    return (route.stops || []).map((s, idx, arr) => {
      if (typeof s.lat === "number" && typeof s.lng === "number") {
        return { ...s, lat: s.lat, lng: s.lng, idx };
      }
      // Graceful geometric spread for future routes before explicit stop coords are added
      const ang = (idx / Math.max(arr.length, 1)) * Math.PI * 1.4 - 0.7;
      return {
        ...s,
        lat: Number((baseLat + Math.sin(ang) * 0.018).toFixed(4)),
        lng: Number((baseLng + (idx - arr.length / 2) * 0.014).toFixed(4)),
        idx,
      };
    });
  }

  function renderSvgRouteCanvas(stops, activeIdx, cityName) {
    const W = 640;
    const H = 390;
    const padX = 58;
    const padY = 56;
    const lats = stops.map((s) => s.lat);
    const lngs = stops.map((s) => s.lng);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);
    const spanLat = Math.max(0.008, maxLat - minLat);
    const spanLng = Math.max(0.008, maxLng - minLng);

    const pts = stops.map((s) => ({
      ...s,
      x: Math.round(padX + ((s.lng - minLng) / spanLng) * (W - padX * 2)),
      y: Math.round(padY + ((maxLat - s.lat) / spanLat) * (H - padY * 2)),
    }));

    const pathD = pts
      .map((p, i) => (i === 0 ? `M ${p.x} ${p.y}` : `L ${p.x} ${p.y}`))
      .join(" ");

    const grid = [];
    for (let x = 80; x < W; x += 80) {
      grid.push(`<line x1="${x}" y1="18" x2="${x}" y2="${H - 18}" stroke="#e4dccb" stroke-dasharray="3 4" />`);
    }
    for (let y = 65; y < H; y += 65) {
      grid.push(`<line x1="18" y1="${y}" x2="${W - 18}" y2="${y}" stroke="#e4dccb" stroke-dasharray="3 4" />`);
    }

    const nodes = pts
      .map((p, i) => {
        const active = i === activeIdx;
        const r = active ? 15 : 11.5;
        const fill = active ? "#b33a2b" : "#245b52";
        const shortName = p.place.length > 9 ? `${p.place.slice(0, 9)}…` : p.place;
        const labelBelow = p.y < 78 || (i % 2 === 1 && p.y < H - 55);
        const labelY = labelBelow ? p.y + r + 15 : p.y - r - 7;
        return `
          <g class="svg-route-node" data-rstop="${i}" style="cursor:pointer;">
            ${active ? `<circle cx="${p.x}" cy="${p.y}" r="${r + 6}" fill="rgba(179,58,43,0.18)" />` : ""}
            <circle cx="${p.x}" cy="${p.y}" r="${r}" fill="${fill}" stroke="#fffdf8" stroke-width="2.5" />
            <text x="${p.x}" y="${p.y + 4}" text-anchor="middle" font-size="11" font-weight="700" fill="#fffdf8">${i + 1}</text>
            <text x="${p.x}" y="${labelY}" text-anchor="middle" font-size="${active ? 12 : 10.5}" font-weight="${active ? 700 : 500}" fill="#1c1917">${esc(shortName)}</text>
          </g>`;
      })
      .join("");

    return `
      <svg viewBox="0 0 ${W} ${H}" class="svg-fallback-map" role="img" aria-label="${esc(cityName)}路线矢量动线图">
        <rect x="0" y="0" width="${W}" height="${H}" fill="#f4efe4" rx="10" />
        ${grid.join("")}
        <text x="20" y="30" font-size="11" fill="#78716c">${esc(cityName)} · 路线经纬度矢量动线图（离线可用 · 点击标号切换站点）</text>
        <path d="${pathD}" fill="none" stroke="#b33a2b" stroke-width="3" stroke-dasharray="7 5" stroke-linecap="round" stroke-linejoin="round" opacity="0.85" />
        ${nodes}
      </svg>`;
  }

  function mountRouteExplorer(containerEl, options) {
    const { guide, guides, cityGeo, showToast } = options || {};
    const routes = guide?.itineraries?.routes || [];
    if (!containerEl || !routes.length) return { destroy() {} };

    let routeIdx = 0;
    let activeStopIdx = 0;
    let tileMode = "amap"; // amap | carto | svg
    let leafletMap = null;
    let markers = [];
    let tourTimer = null;

    function stopTour() {
      if (tourTimer) {
        clearInterval(tourTimer);
        tourTimer = null;
      }
      const playBtn = containerEl.querySelector("#routeTourPlayBtn");
      if (playBtn) {
        playBtn.textContent = "▶ 自动巡游导览";
        playBtn.classList.remove("playing");
      }
    }

    function destroyMap() {
      if (leafletMap) {
        try {
          leafletMap.remove();
        } catch {}
        leafletMap = null;
      }
      markers = [];
    }

    function updateStopHighlight(shouldFly) {
      const route = routes[routeIdx];
      const stops = resolveStopCoords(route, cityGeo);
      const cur = stops[activeStopIdx] || stops[0];

      containerEl.querySelectorAll("[data-rstop-row]").forEach((row) => {
        const active = Number(row.dataset.rstopRow) === activeStopIdx;
        row.classList.toggle("active", active);
      });

      // Update bottom active stop focus bar
      const bar = containerEl.querySelector("#routeFocusBar");
      if (bar && cur) {
        const amapUrl = `https://www.amap.com/search?query=${encodeURIComponent(`${guide.name} ${cur.place}`)}`;
        const prev = activeStopIdx > 0 ? stops[activeStopIdx - 1] : null;
        const km = prev ? haversineKm(prev, cur) : null;
        const distTxt = km != null ? ` · 距上一站约 ${km < 1 ? `${Math.round(km * 1000)}m` : `${km.toFixed(1)}km`}` : " · 路线起点";
        bar.innerHTML = `
          <div class="route-focus-info">
            <span class="route-focus-num">第 ${activeStopIdx + 1}/${stops.length} 站 · ${esc(cur.time || "")}${distTxt}</span>
            <strong>${esc(cur.place)}</strong>
            <p>${esc(cur.detail || "")}</p>
          </div>
          <div class="route-focus-actions">
            <a class="btn ghost btn-xs" style="text-decoration:none;" href="${esc(amapUrl)}" target="_blank" rel="noopener noreferrer">🧭 高德导航 ↗</a>
          </div>`;
      }

      if (tileMode === "svg") {
        const mapBox = containerEl.querySelector("#routeMapStage");
        if (mapBox) {
          mapBox.innerHTML = renderSvgRouteCanvas(stops, activeStopIdx, guide.name);
          mapBox.querySelectorAll("[data-rstop]").forEach((el) => {
            el.addEventListener("click", () => {
              stopTour();
              activeStopIdx = Number(el.dataset.rstop);
              updateStopHighlight(true);
            });
          });
        }
        return;
      }

      if (leafletMap && markers.length) {
        markers.forEach((m, idx) => {
          const el = m.getElement?.();
          if (el) {
            const inner = el.querySelector(".route-num-pin");
            if (inner) inner.classList.toggle("active", idx === activeStopIdx);
          }
        });
        const target = markers[activeStopIdx];
        if (target && cur && shouldFly) {
          leafletMap.flyTo([cur.lat, cur.lng], Math.max(leafletMap.getZoom(), 14), { duration: 0.72 });
          target.openPopup();
        }
      }
    }

    async function mountMapEngine() {
      destroyMap();
      const mapBox = containerEl.querySelector("#routeMapStage");
      if (!mapBox) return;
      const route = routes[routeIdx];
      const stops = resolveStopCoords(route, cityGeo);

      if (tileMode === "svg") {
        updateStopHighlight(false);
        return;
      }

      mapBox.innerHTML = `<div class="route-map-loading">正在加载路线实景底图…</div>`;
      const L = await loadLeaflet();
      if (!L || !containerEl.querySelector("#routeMapStage")) {
        tileMode = "svg";
        updateStopHighlight(false);
        return;
      }

      mapBox.innerHTML = `<div id="routeLeafletMount" style="width:100%;height:100%;border-radius:10px;"></div>`;
      const map = L.map("routeLeafletMount", { zoomControl: true, scrollWheelZoom: true });
      leafletMap = map;

      const tileUrl =
        tileMode === "amap"
          ? "https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}"
          : "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png";
      const tileOpts =
        tileMode === "amap"
          ? { subdomains: ["1", "2", "3", "4"], maxZoom: 18, attribution: "&copy; 高德地图" }
          : { subdomains: "abcd", maxZoom: 19, attribution: "&copy; OSM &copy; CARTO" };
      L.tileLayer(tileUrl, tileOpts).addTo(map);

      const latlngs = stops.map((s) => [s.lat, s.lng]);
      // Soft halo polyline + crisp dashed route path
      L.polyline(latlngs, { color: "#fffdf8", weight: 7, opacity: 0.85 }).addTo(map);
      const poly = L.polyline(latlngs, {
        color: "#b33a2b",
        weight: 3.5,
        opacity: 0.92,
        dashArray: "8 6",
      }).addTo(map);

      markers = stops.map((s, idx) => {
        const icon = L.divIcon({
          className: "route-num-pin-wrap",
          html: `<div class="route-num-pin ${idx === activeStopIdx ? "active" : ""}">${idx + 1}</div>`,
          iconSize: [28, 28],
          iconAnchor: [14, 14],
        });
        const m = L.marker([s.lat, s.lng], { icon }).addTo(map);
        m.bindPopup(
          `<div style="font-size:12.5px;line-height:1.5;max-width:210px;">
            <strong style="color:#b33a2b;">#${idx + 1} ${esc(s.time || "")}</strong><br/>
            <strong>${esc(s.place)}</strong>
          </div>`
        );
        m.on("click", () => {
          stopTour();
          activeStopIdx = idx;
          updateStopHighlight(false);
        });
        return m;
      });

      const bounds = poly.getBounds();
      if (bounds.isValid()) {
        map.fitBounds(bounds, { padding: [36, 36], maxZoom: 15 });
      }
      updateStopHighlight(false);
    }

    function renderUI() {
      stopTour();
      const route = routes[routeIdx];
      const stops = resolveStopCoords(route, cityGeo);

      // Compute total straight-line span for quick pace overview
      let totalKm = 0;
      for (let i = 1; i < stops.length; i++) {
        totalKm += haversineKm(stops[i - 1], stops[i]) || 0;
      }

      containerEl.innerHTML = `
        <div class="route-explorer-card">
          <div class="route-explorer-top">
            <div class="filter-row" style="margin:0;">
              ${routes
                .map(
                  (r, i) =>
                    `<button type="button" class="filter-pill ${i === routeIdx ? "active" : ""}" data-rtab="${i}">路线 ${i + 1}（${(r.stops || []).length} 站）</button>`
                )
                .join("")}
            </div>
            <div class="route-explorer-controls">
              <div class="filter-row" style="margin:0;">
                ${[
                  ["amap", "高德动线"],
                  ["carto", "国际底图"],
                  ["svg", "离线矢量"],
                ]
                  .map(
                    ([k, lbl]) =>
                      `<button type="button" class="filter-pill ${tileMode === k ? "active" : ""}" data-rtile="${k}">${lbl}</button>`
                  )
                  .join("")}
              </div>
              <button type="button" class="btn primary btn-xs" id="routeTourPlayBtn">▶ 自动巡游导览</button>
              <button type="button" class="btn ghost btn-xs" id="importRouteToPlanBtn">+ 导入整条路线</button>
            </div>
          </div>

          <div class="route-explorer-header">
            <h3>${esc(route.title)}</h3>
            <span class="route-pace">${esc(route.pace || "")}${totalKm > 0.2 ? ` · 动线跨度约 ${totalKm.toFixed(1)} km` : ""}</span>
          </div>

          <div class="route-explorer-grid">
            <div class="route-map-column">
              <div id="routeMapStage" class="route-map-stage"></div>
              <div id="routeFocusBar" class="route-focus-bar"></div>
            </div>

            <div class="route-stops-rail">
              ${stops
                .map((s, idx) => {
                  const prev = idx > 0 ? stops[idx - 1] : null;
                  const legKm = prev ? haversineKm(prev, s) : null;
                  return `
                    <button type="button" class="route-rail-item ${idx === activeStopIdx ? "active" : ""}" data-rstop-row="${idx}">
                      <span class="route-rail-num">${idx + 1}</span>
                      <div class="route-rail-body">
                        <div class="route-rail-meta">
                          <span class="stop-time">${esc(s.time || "")}</span>
                          ${legKm != null ? `<span class="route-leg-dist">↓ 约 ${legKm < 1 ? `${Math.round(legKm * 1000)}m` : `${legKm.toFixed(1)}km`}</span>` : `<span class="route-leg-dist">起点</span>`}
                        </div>
                        <h4>${esc(s.place)}</h4>
                        <p>${esc(s.detail || "")}</p>
                      </div>
                    </button>`;
                })
                .join("")}
            </div>
          </div>
        </div>`;

      containerEl.querySelectorAll("[data-rtab]").forEach((btn) =>
        btn.addEventListener("click", () => {
          routeIdx = Number(btn.dataset.rtab);
          activeStopIdx = 0;
          renderUI();
        })
      );
      containerEl.querySelectorAll("[data-rtile]").forEach((btn) =>
        btn.addEventListener("click", () => {
          tileMode = btn.dataset.rtile;
          renderUI();
        })
      );
      containerEl.querySelectorAll("[data-rstop-row]").forEach((row) =>
        row.addEventListener("click", () => {
          stopTour();
          activeStopIdx = Number(row.dataset.rstopRow);
          updateStopHighlight(true);
        })
      );

      containerEl.querySelector("#routeTourPlayBtn")?.addEventListener("click", (e) => {
        if (tourTimer) {
          stopTour();
          return;
        }
        const btn = e.currentTarget;
        btn.textContent = "⏹ 停止巡游";
        btn.classList.add("playing");
        activeStopIdx = 0;
        updateStopHighlight(true);
        tourTimer = setInterval(() => {
          if (activeStopIdx + 1 >= stops.length) {
            stopTour();
            if (showToast) showToast("已完成本条路线全部站点巡游导览");
            return;
          }
          activeStopIdx += 1;
          updateStopHighlight(true);
        }, 2300);
      });

      containerEl.querySelector("#importRouteToPlanBtn")?.addEventListener("click", () => {
        if (window.TravelInteractive?.quickAddToCityPlan) {
          let added = 0;
          stops.forEach((s) => {
            if (window.TravelInteractive.quickAddToCityPlan(guide.id, s.place, `${s.time || ""} · ${s.detail || ""}`, guides)) {
              added += 1;
            }
          });
          if (showToast) {
            showToast(
              added > 0
                ? `📅 已将「${route.title}」新增 ${added} 站导入行程工坊（点顶部「行程」即可编排）`
                : `本条路线的站点已全部在「${guide.name}」行程中`
            );
          }
        }
      });

      mountMapEngine();
    }

    renderUI();

    return {
      destroy() {
        stopTour();
        destroyMap();
      },
    };
  }

  window.CityRouteMap = { mountRouteExplorer };
})();
