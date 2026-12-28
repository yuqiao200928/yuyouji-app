/**
 * 瑜游记 (yuyouji.app) · 同城全览（打卡点 + 老字号 + Day 1–3 路线）交互地图与一键导航
 *
 * 能力：
 * - 统一叠加展示「核心打卡点（松青针）」「地道老字号（暖柿针）」与「Day 1–3 顺路轨迹」
 * - 图层筛选：同城全览 / 仅看路线 / 核心打卡 / 地道老店；路线支持「全部路线」或单日切换
 * - 高德中文底图 / 国际底图 / 离线矢量图三模无缝切换
 * - 一键唤起原生「高德地图导航」与「Apple 地图」
 * - 双向联动：点击列表或地图任意点位即时聚焦、查看简介并可一键加入行程单
 */

(function () {
  let leafletPromise = null;
  const DAY_COLORS = ["#c85a32", "#1d4e42", "#2b6cb0"];

  const SVG_PLAY =
    '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4"/></svg>';
  const SVG_STOP =
    '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2"/></svg>';
  const SVG_NAV =
    '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="3 11 22 2 13 21 11 13 3 11"/></svg>';
  const SVG_MAP_PIN =
    '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>';

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function cleanText(str) {
    return String(str ?? "")
      .replace(/\*\*/g, "")
      .replace(/【[^】]{1,16}】[:：]?\s*/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function normName(str) {
    return String(str ?? "")
      .replace(/\*\*/g, "")
      .replace(/[（(][^）)]*[）)]/g, "")
      .replace(/[^\u4e00-\u9fa5a-zA-Z0-9]/g, "")
      .toLowerCase();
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

  function buildMapNavLinks(cityName, placeName, lat, lng, isExact) {
    const shortPlace = cleanText(placeName).split(/[（(]/, 1)[0].trim();
    const q = encodeURIComponent(`${cityName} ${shortPlace}`);
    const amapUrl =
      typeof lat === "number" && typeof lng === "number" && isExact
        ? `https://uri.amap.com/marker?position=${lng},${lat}&name=${encodeURIComponent(shortPlace)}&src=yuyouji&coordinate=wgs84&callnative=1`
        : `https://uri.amap.com/search?keyword=${q}&city=${encodeURIComponent(cityName)}&callnative=1`;
    const appleUrl =
      typeof lat === "number" && typeof lng === "number" && isExact
        ? `https://maps.apple.com/?q=${q}&ll=${lat},${lng}`
        : `https://maps.apple.com/?q=${q}`;
    return { amapUrl, appleUrl };
  }

  function resolveStopCoords(route, cityGeo) {
    const baseLat = cityGeo?.lat || 31.23;
    const baseLng = cityGeo?.lng || 121.47;
    return (route?.stops || []).map((s, idx, arr) => {
      if (typeof s.lat === "number" && typeof s.lng === "number") {
        return { ...s, lat: s.lat, lng: s.lng, coordExact: true, idx };
      }
      const ang = (idx / Math.max(arr.length, 1)) * Math.PI * 1.4 - 0.7;
      return {
        ...s,
        lat: Number((baseLat + Math.sin(ang) * 0.018).toFixed(4)),
        lng: Number((baseLng + (idx - arr.length / 2) * 0.014).toFixed(4)),
        coordExact: false,
        idx,
      };
    });
  }

  function hashSeed(str) {
    let h = 0;
    const s = String(str || "");
    for (let i = 0; i < s.length; i++) {
      h = (h * 31 + s.charCodeAt(i)) | 0;
    }
    return Math.abs(h);
  }

  function buildUnifiedCityPois(guide, cityGeo) {
    const baseLat = cityGeo?.lat || guide?.geo?.lat || 31.23;
    const baseLng = cityGeo?.lng || guide?.geo?.lng || 121.47;
    const routes = guide?.itineraries?.routes || [];
    const routeStopList = [];

    routes.forEach((rt, rIdx) => {
      resolveStopCoords(rt, cityGeo).forEach((st) => {
        routeStopList.push({
          ...st,
          routeIdx: rIdx,
          norm: normName(st.place),
          districtNorm: normName(st.detail || ""),
        });
      });
    });

    function matchStop(name, district) {
      const target = normName(name);
      if (target) {
        for (const st of routeStopList) {
          if (!st.norm || !st.coordExact) continue;
          if (st.norm === target) return { lat: st.lat, lng: st.lng, exact: true };
        }
        if (target.length >= 2) {
          for (const st of routeStopList) {
            if (!st.norm || !st.coordExact) continue;
            if (st.norm.includes(target) || target.includes(st.norm.slice(0, Math.max(2, Math.min(4, st.norm.length))))) {
              return { lat: st.lat, lng: st.lng, exact: true };
            }
          }
        }
      }
      // District centroid fallback with deterministic non-overlapping offset
      const dKey = normName(district).slice(0, 3);
      let anchorLat = baseLat;
      let anchorLng = baseLng;
      if (dKey.length >= 2) {
        const hit = routeStopList.find((st) => st.coordExact && st.districtNorm.includes(dKey));
        if (hit) {
          anchorLat = hit.lat;
          anchorLng = hit.lng;
        }
      }
      const seed = hashSeed(name);
      const ang = ((seed % 360) * Math.PI) / 180;
      const rad = 0.0028 + ((seed % 11) * 0.00055);
      return {
        lat: Number((anchorLat + Math.sin(ang) * rad).toFixed(5)),
        lng: Number((anchorLng + Math.cos(ang) * rad * 1.15).toFixed(5)),
        exact: false,
      };
    }

    const spots = (guide?.landmarks?.items || []).map((lm, i) => {
      const pos = matchStop(lm.name, lm.district || "");
      return {
        uid: `spot-${i}`,
        kind: "spot",
        name: cleanText(lm.name).split(/[（(]/, 1)[0].trim() || lm.name,
        fullName: lm.name,
        subtitle: `${cleanText(lm.district || "")}${lm.recommendedDuration ? ` · ${cleanText(lm.recommendedDuration)}` : ""}`,
        detail: cleanText(lm.photoSpot || lm.description || ""),
        meta: cleanText(lm.ticketInfo || ""),
        lat: pos.lat,
        lng: pos.lng,
        coordExact: pos.exact,
      };
    });

    const foods = (guide?.foods?.items || []).map((fd, i) => {
      const pos = matchStop(fd.name, fd.district || "");
      const must = (fd.mustOrder || []).slice(0, 2).join("、");
      return {
        uid: `food-${i}`,
        kind: "food",
        name: cleanText(fd.name).split(/[（(]/, 1)[0].trim() || fd.name,
        fullName: fd.name,
        subtitle: `${cleanText(fd.type || "老字号")}${fd.avgPrice ? ` · ${cleanText(fd.avgPrice).split(/[（(；]/, 1)[0]}` : ""}`,
        detail: cleanText(fd.localVerdict || fd.description || ""),
        meta: must ? `必点：${must}` : cleanText(fd.district || ""),
        lat: pos.lat,
        lng: pos.lng,
        coordExact: pos.exact,
      };
    });

    return { routeStopList, spots, foods };
  }

  function resolvePlaceNavLinks(guide, itemName) {
    const cityName = guide?.name || "";
    const cityGeo = guide?.geo || {};
    const target = normName(itemName);
    const routes = guide?.itineraries?.routes || [];
    for (const rt of routes) {
      for (const st of rt.stops || []) {
        if (typeof st.lat !== "number" || typeof st.lng !== "number") continue;
        const stNorm = normName(st.place);
        if (
          stNorm === target ||
          (target.length >= 2 && (stNorm.includes(target) || target.includes(stNorm.slice(0, Math.max(2, Math.min(4, stNorm.length))))))
        ) {
          return buildMapNavLinks(cityName, itemName, st.lat, st.lng, true);
        }
      }
    }
    return buildMapNavLinks(cityName, itemName, cityGeo.lat, cityGeo.lng, false);
  }

  function renderSvgCanvas(polylines, pins, activeUid, cityName) {
    const W = 640;
    const H = 390;
    const padX = 56;
    const padY = 54;
    const allPts = [];
    polylines.forEach((pl) => pl.pts.forEach((p) => allPts.push(p)));
    pins.forEach((p) => allPts.push(p));
    if (!allPts.length) return "";

    const lats = allPts.map((s) => s.lat);
    const lngs = allPts.map((s) => s.lng);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);
    const spanLat = Math.max(0.008, maxLat - minLat);
    const spanLng = Math.max(0.008, maxLng - minLng);

    const toXY = (s) => ({
      x: Math.round(padX + ((s.lng - minLng) / spanLng) * (W - padX * 2)),
      y: Math.round(padY + ((maxLat - s.lat) / spanLat) * (H - padY * 2)),
    });

    const grid = [];
    for (let x = 80; x < W; x += 80) grid.push(`<line x1="${x}" y1="18" x2="${x}" y2="${H - 18}" stroke="#e6e1d6" stroke-dasharray="3 4" />`);
    for (let y = 65; y < H; y += 65) grid.push(`<line x1="18" y1="${y}" x2="${W - 18}" y2="${y}" stroke="#e6e1d6" stroke-dasharray="3 4" />`);

    const lineSvgs = polylines
      .map((pl) => {
        const d = pl.pts
          .map((p, i) => {
            const xy = toXY(p);
            return `${i === 0 ? "M" : "L"} ${xy.x} ${xy.y}`;
          })
          .join(" ");
        return `<path d="${d}" fill="none" stroke="${pl.color}" stroke-width="3" stroke-dasharray="7 5" stroke-linecap="round" stroke-linejoin="round" opacity="0.88" />`;
      })
      .join("");

    const pinSvgs = pins
      .map((p, i) => {
        const xy = toXY(p);
        const active = p.uid === activeUid;
        const r = active ? 13 : p.kind === "route" ? 10.5 : 8;
        const fill = p.kind === "food" ? "#c85a32" : p.kind === "spot" ? "#1d4e42" : p.color || "#1d4e42";
        const shortName = p.labelText.length > 8 ? `${p.labelText.slice(0, 8)}…` : p.labelText;
        const showLabel = active || p.kind === "route" || pins.length <= 14;
        const labelBelow = xy.y < 76 || (i % 2 === 1 && xy.y < H - 56);
        const labelY = labelBelow ? xy.y + r + 14 : xy.y - r - 6;
        return `
          <g class="svg-route-node" data-pin-uid="${esc(p.uid)}" style="cursor:pointer;">
            ${active ? `<circle cx="${xy.x}" cy="${xy.y}" r="${r + 6}" fill="${fill}" opacity="0.18" />` : ""}
            <circle cx="${xy.x}" cy="${xy.y}" r="${r}" fill="${fill}" stroke="#ffffff" stroke-width="2.2" />
            ${p.badge ? `<text x="${xy.x}" y="${xy.y + 3.6}" text-anchor="middle" font-size="${active ? 10.5 : 9.5}" font-weight="700" fill="#ffffff">${esc(p.badge)}</text>` : ""}
            ${showLabel ? `<text x="${xy.x}" y="${labelY}" text-anchor="middle" font-size="${active ? 11.5 : 10}" font-weight="${active ? 700 : 500}" fill="#18181b">${esc(shortName)}</text>` : ""}
          </g>`;
      })
      .join("");

    return `
      <svg viewBox="0 0 ${W} ${H}" class="svg-fallback-map" role="img" aria-label="${esc(cityName)}同城全览矢量地图">
        <rect x="0" y="0" width="${W}" height="${H}" fill="#f6f4ee" rx="10" />
        ${grid.join("")}
        <text x="18" y="28" font-size="11" fill="#71717a">${esc(cityName)} · 同城坐标矢量图（离线可用 · 点击点位切换详情）</text>
        ${lineSvgs}
        ${pinSvgs}
      </svg>`;
  }

  function mountRouteExplorer(containerEl, options) {
    const { guide, guides, cityGeo, showToast } = options || {};
    const routes = guide?.itineraries?.routes || [];
    if (!containerEl || (!routes.length && !(guide?.landmarks?.items || []).length)) return { destroy() {} };

    const unified = buildUnifiedCityPois(guide, cityGeo);
    let layerMode = "all"; // all | routes | spots | foods
    let routeFilter = routes.length > 1 ? "all" : "0"; // all | "0" | "1" | "2"
    let tileMode = "amap"; // amap | carto | svg
    let activeUid = "";
    let leafletMap = null;
    let markerByUid = {};
    let tourTimer = null;

    function getVisiblePolylines() {
      if (layerMode === "spots" || layerMode === "foods") return [];
      const indices =
        routeFilter === "all" ? routes.slice(0, 3).map((_, i) => i) : [Math.min(routes.length - 1, Number(routeFilter) || 0)];
      return indices
        .filter((i) => routes[i])
        .map((i) => ({
          routeIdx: i,
          color: DAY_COLORS[i % DAY_COLORS.length],
          pts: resolveStopCoords(routes[i], cityGeo),
        }));
    }

    function getVisiblePins() {
      const pins = [];
      if (layerMode === "all" || layerMode === "routes") {
        const lines = getVisiblePolylines();
        lines.forEach((pl) => {
          pl.pts.forEach((st, sIdx) => {
            pins.push({
              uid: `rt-${pl.routeIdx}-${sIdx}`,
              kind: "route",
              routeIdx: pl.routeIdx,
              stopIdx: sIdx,
              color: pl.color,
              badge: routeFilter === "all" ? `D${pl.routeIdx + 1}` : String(sIdx + 1),
              labelText: cleanText(st.place).split(/[（(]/, 1)[0].trim() || st.place,
              fullName: st.place,
              subtitle: `Day ${pl.routeIdx + 1} · 第 ${sIdx + 1} 站${st.time ? ` · ${st.time}` : ""}`,
              detail: cleanText(st.detail || ""),
              meta: st.idx > 0 ? (() => {
                const km = haversineKm(pl.pts[st.idx - 1], st);
                return km != null ? `距上一站约 ${km < 1 ? `${Math.round(km * 1000)}m` : `${km.toFixed(1)}km`}` : "";
              })() : "当日路线起点",
              lat: st.lat,
              lng: st.lng,
              coordExact: st.coordExact,
            });
          });
        });
      }
      if (layerMode === "all" || layerMode === "spots") {
        unified.spots.forEach((sp) => {
          // Avoid duplicate overlapping markers when in "all" mode and exact route stop shares name
          if (layerMode === "all" && pins.some((x) => normName(x.labelText) === normName(sp.name))) return;
          pins.push({ ...sp, badge: "", labelText: sp.name });
        });
      }
      if (layerMode === "all" || layerMode === "foods") {
        unified.foods.forEach((fd) => {
          if (layerMode === "all" && pins.some((x) => normName(x.labelText) === normName(fd.name))) return;
          pins.push({ ...fd, badge: "", labelText: fd.name });
        });
      }
      return pins;
    }

    function stopTour() {
      if (tourTimer) {
        clearInterval(tourTimer);
        tourTimer = null;
      }
      const playBtn = containerEl.querySelector("#routeTourPlayBtn");
      if (playBtn) {
        playBtn.innerHTML = `${SVG_PLAY}<span>自动巡游</span>`;
        playBtn.classList.remove("playing");
      }
    }

    function destroyMap() {
      if (leafletMap) {
        try { leafletMap.remove(); } catch {}
        leafletMap = null;
      }
      markerByUid = {};
    }

    function updateFocusBar(shouldFly) {
      const pins = getVisiblePins();
      if (!pins.length) return;
      let cur = pins.find((p) => p.uid === activeUid);
      if (!cur) {
        cur = pins[0];
        activeUid = cur.uid;
      }

      containerEl.querySelectorAll("[data-pin-row]").forEach((row) => {
        row.classList.toggle("active", row.dataset.pinRow === activeUid);
      });

      const bar = containerEl.querySelector("#routeFocusBar");
      if (bar && cur) {
        const nav = buildMapNavLinks(guide.name, cur.labelText, cur.lat, cur.lng, cur.coordExact);
        const typeLabel = cur.kind === "food" ? "地道老店" : cur.kind === "spot" ? "核心打卡" : cur.subtitle;
        bar.innerHTML = `
          <div class="route-focus-info">
            <span class="route-focus-num">${esc(typeLabel)}${cur.meta ? ` · ${esc(cur.meta)}` : ""}</span>
            <strong>${esc(cur.labelText)}</strong>
            <p>${esc(cur.detail || cur.subtitle || "")}</p>
          </div>
          <div class="route-focus-actions">
            <a class="nav-chip-btn primary" href="${esc(nav.amapUrl)}" target="_blank" rel="noopener noreferrer">${SVG_NAV}<span>高德导航 ↗</span></a>
            <a class="nav-chip-btn" href="${esc(nav.appleUrl)}" target="_blank" rel="noopener noreferrer">${SVG_MAP_PIN}<span>Apple 地图 ↗</span></a>
            <button type="button" class="nav-chip-btn" id="focusBarAddPlanBtn">+ 行程</button>
          </div>`;

        bar.querySelector("#focusBarAddPlanBtn")?.addEventListener("click", () => {
          if (window.TravelInteractive?.quickAddToCityPlan) {
            const added = window.TravelInteractive.quickAddToCityPlan(
              guide.id,
              cur.labelText,
              cur.subtitle || cur.meta || "",
              guides
            );
            if (showToast) {
              showToast(added ? `已将「${cur.labelText}」加入 Day 1 行程` : `「${cur.labelText}」已在行程中`);
            }
          }
        });
      }

      if (tileMode === "svg") {
        const mapBox = containerEl.querySelector("#routeMapStage");
        if (mapBox) {
          mapBox.innerHTML = renderSvgCanvas(getVisiblePolylines(), pins, activeUid, guide.name);
          mapBox.querySelectorAll("[data-pin-uid]").forEach((el) => {
            el.addEventListener("click", () => {
              stopTour();
              activeUid = el.dataset.pinUid;
              updateFocusBar(true);
            });
          });
        }
        return;
      }

      if (leafletMap) {
        Object.entries(markerByUid).forEach(([uid, m]) => {
          const el = m.getElement?.();
          if (el) {
            const inner = el.querySelector(".route-num-pin");
            if (inner) inner.classList.toggle("active", uid === activeUid);
          }
        });
        const target = markerByUid[activeUid];
        if (target && cur && shouldFly) {
          leafletMap.flyTo([cur.lat, cur.lng], Math.max(leafletMap.getZoom(), 14), { duration: 0.65 });
          target.openPopup();
        }
      }
    }

    async function mountMapEngine() {
      destroyMap();
      const mapBox = containerEl.querySelector("#routeMapStage");
      if (!mapBox) return;
      const pins = getVisiblePins();
      const polylines = getVisiblePolylines();

      if (tileMode === "svg") {
        updateFocusBar(false);
        return;
      }

      mapBox.innerHTML = `<div class="route-map-loading">正在加载同城底图…</div>`;
      const L = await loadLeaflet();
      if (!L || !containerEl.querySelector("#routeMapStage")) {
        tileMode = "svg";
        updateFocusBar(false);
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

      const allCoords = [];
      polylines.forEach((pl) => {
        const latlngs = pl.pts.map((s) => [s.lat, s.lng]);
        latlngs.forEach((ll) => allCoords.push(ll));
        L.polyline(latlngs, { color: "#ffffff", weight: 6.5, opacity: 0.85 }).addTo(map);
        L.polyline(latlngs, { color: pl.color, weight: 3.4, opacity: 0.92, dashArray: "8 5" }).addTo(map);
      });

      markerByUid = {};
      pins.forEach((p) => {
        allCoords.push([p.lat, p.lng]);
        const pinCls =
          p.kind === "food"
            ? "route-num-pin is-food"
            : p.kind === "spot"
            ? "route-num-pin is-spot"
            : "route-num-pin";
        const bgStyle = p.kind === "route" ? `background:${p.color};` : "";
        const size = p.kind === "route" ? 26 : 18;
        const icon = L.divIcon({
          className: "route-num-pin-wrap",
          html: `<div class="${pinCls} ${p.uid === activeUid ? "active" : ""}" style="${bgStyle}">${esc(p.badge || "")}</div>`,
          iconSize: [size, size],
          iconAnchor: [size / 2, size / 2],
        });
        const m = L.marker([p.lat, p.lng], { icon }).addTo(map);
        const nav = buildMapNavLinks(guide.name, p.labelText, p.lat, p.lng, p.coordExact);
        m.bindPopup(
          `<div style="font-size:12.5px;line-height:1.5;max-width:220px;">
            <strong style="color:${p.kind === "food" ? "#c85a32" : "#1d4e42"};">${esc(p.kind === "food" ? "地道老店" : p.kind === "spot" ? "核心打卡" : p.subtitle)}</strong><br/>
            <strong>${esc(p.labelText)}</strong>
            <div style="display:flex;gap:8px;margin-top:6px;flex-wrap:wrap;">
              <a href="${esc(nav.amapUrl)}" target="_blank" rel="noopener noreferrer" style="color:#1d4e42;font-weight:600;text-decoration:none;">高德导航 ↗</a>
              <a href="${esc(nav.appleUrl)}" target="_blank" rel="noopener noreferrer" style="color:#52525b;text-decoration:none;">Apple 地图 ↗</a>
            </div>
          </div>`
        );
        m.on("click", () => {
          stopTour();
          activeUid = p.uid;
          updateFocusBar(false);
        });
        markerByUid[p.uid] = m;
      });

      if (allCoords.length) {
        map.fitBounds(L.latLngBounds(allCoords), { padding: [34, 34], maxZoom: 15 });
      }
      updateFocusBar(false);
    }

    function renderUI() {
      stopTour();
      const pins = getVisiblePins();
      if (!pins.some((p) => p.uid === activeUid)) activeUid = pins[0]?.uid || "";
      const activeDayIdx = routeFilter === "all" ? null : Number(routeFilter);
      const activeRoute = activeDayIdx != null ? routes[activeDayIdx] : null;
      const showDayTabs = layerMode === "all" || layerMode === "routes";

      containerEl.innerHTML = `
        <div class="route-explorer-card">
          <div class="route-explorer-top">
            <div class="filter-row" style="margin:0;">
              ${[
                ["all", `同城全览 (${pins.length})`],
                ["routes", "仅看路线"],
                ["spots", `核心打卡 (${unified.spots.length})`],
                ["foods", `地道老店 (${unified.foods.length})`],
              ]
                .map(([k, lbl]) => `<button type="button" class="filter-pill ${layerMode === k ? "active" : ""}" data-rlayer="${k}">${lbl}</button>`)
                .join("")}
            </div>
            <div class="route-explorer-controls">
              <div class="filter-row" style="margin:0;">
                ${[
                  ["amap", "高德底图"],
                  ["carto", "国际底图"],
                  ["svg", "离线矢量"],
                ]
                  .map(([k, lbl]) => `<button type="button" class="filter-pill ${tileMode === k ? "active" : ""}" data-rtile="${k}">${lbl}</button>`)
                  .join("")}
              </div>
              <button type="button" class="btn-pine btn-sm-com inline-icon" id="routeTourPlayBtn">${SVG_PLAY}<span>自动巡游</span></button>
              ${activeRoute ? `<button type="button" class="btn-secondary-com btn-sm-com" id="importRouteToPlanBtn">+ 导入本日路线</button>` : ""}
            </div>
          </div>

          ${showDayTabs && routes.length ? `
            <div class="route-legend-bar">
              <div class="filter-row" style="margin:0;">
                ${routes.length > 1 ? `<button type="button" class="wb-pill ${routeFilter === "all" ? "active" : ""}" data-rday="all">全部路线</button>` : ""}
                ${routes.slice(0, 3).map((rt, i) => `<button type="button" class="wb-pill ${routeFilter === String(i) ? "active" : ""}" data-rday="${i}"><i class="route-color-dot" style="background:${DAY_COLORS[i % DAY_COLORS.length]};"></i>Day ${i + 1}（${(rt.stops || []).length}站）</button>`).join("")}
              </div>
              <div class="route-pin-legend">
                <span><i class="route-color-dot" style="background:#1d4e42;"></i>打卡点</span>
                <span><i class="route-color-dot" style="background:#c85a32;"></i>老字号</span>
              </div>
            </div>` : ""}

          <div class="route-explorer-grid">
            <div class="route-map-column">
              <div id="routeMapStage" class="route-map-stage"></div>
              <div id="routeFocusBar" class="route-focus-bar"></div>
            </div>

            <div class="route-stops-rail">
              ${pins
                .map((p, idx) => {
                  const dotBg = p.kind === "food" ? "#c85a32" : p.kind === "spot" ? "#1d4e42" : p.color || "#1d4e42";
                  return `
                    <button type="button" class="route-rail-item ${p.uid === activeUid ? "active" : ""}" data-pin-row="${esc(p.uid)}">
                      <span class="route-rail-num" style="background:${dotBg};">${esc(p.badge || (p.kind === "food" ? "食" : "景") || idx + 1)}</span>
                      <div class="route-rail-body">
                        <div class="route-rail-meta">
                          <span class="stop-time">${esc(p.kind === "food" ? "老字号" : p.kind === "spot" ? "打卡点" : p.subtitle)}</span>
                          ${p.meta ? `<span class="route-leg-dist">${esc(p.meta)}</span>` : ""}
                        </div>
                        <h4>${esc(p.labelText)}</h4>
                        <p>${esc(p.detail || p.subtitle || "")}</p>
                      </div>
                    </button>`;
                })
                .join("")}
            </div>
          </div>
        </div>`;

      containerEl.querySelectorAll("[data-rlayer]").forEach((btn) =>
        btn.addEventListener("click", () => { layerMode = btn.dataset.rlayer; renderUI(); })
      );
      containerEl.querySelectorAll("[data-rday]").forEach((btn) =>
        btn.addEventListener("click", () => { routeFilter = btn.dataset.rday; renderUI(); })
      );
      containerEl.querySelectorAll("[data-rtile]").forEach((btn) =>
        btn.addEventListener("click", () => { tileMode = btn.dataset.rtile; renderUI(); })
      );
      containerEl.querySelectorAll("[data-pin-row]").forEach((row) =>
        row.addEventListener("click", () => {
          stopTour();
          activeUid = row.dataset.pinRow;
          updateFocusBar(true);
        })
      );

      containerEl.querySelector("#routeTourPlayBtn")?.addEventListener("click", (e) => {
        if (tourTimer) { stopTour(); return; }
        const btn = e.currentTarget;
        btn.innerHTML = `${SVG_STOP}<span>停止巡游</span>`;
        btn.classList.add("playing");
        let idx = 0;
        activeUid = pins[0]?.uid || "";
        updateFocusBar(true);
        tourTimer = setInterval(() => {
          if (idx + 1 >= pins.length) {
            stopTour();
            if (showToast) showToast("已完成全部点位巡游导览");
            return;
          }
          idx += 1;
          activeUid = pins[idx].uid;
          updateFocusBar(true);
        }, 2300);
      });

      containerEl.querySelector("#importRouteToPlanBtn")?.addEventListener("click", () => {
        if (activeRoute && window.TravelInteractive?.quickAddToCityPlan) {
          let added = 0;
          (activeRoute.stops || []).forEach((s) => {
            if (window.TravelInteractive.quickAddToCityPlan(guide.id, s.place, `${s.time || ""} · ${cleanText(s.detail || "")}`, guides)) {
              added += 1;
            }
          });
          if (showToast) {
            showToast(added > 0 ? `已将「${activeRoute.title}」新增 ${added} 站导入行程单` : "本条路线站点已在行程中");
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

  window.CityRouteMap = { mountRouteExplorer, resolvePlaceNavLinks, buildMapNavLinks };
})();
