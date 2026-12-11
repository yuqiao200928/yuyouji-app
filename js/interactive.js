/**
 * 瑜游记 (yuyouji.app) · 高互动玩法与个人旅行资产引擎
 * 包含：
 * 1. 智能目的地匹配器 & 盲盒摇一站（Matchmaker + Lucky Spin）
 * 2. 双城实时 PK 对比器（实时天气/AQI + 预算 + 景点美食口碑横向对比）
 * 3. 打卡点/美食一键加入行程 & 打卡状态同步
 * 4. 用户自写实测点评（localStorage 持久化，无缝混排进口碑板块）
 * 5. HTML5 Canvas 高清宣纸印章「旅行足迹海报」生成器（1080×1440 小红书/朋友圈比例）
 * 6. 个人全部数据一键 JSON 导出与导入（跨电脑/手机同步足迹、收藏、笔记、行程与点评）
 */

(function () {
  const SPOT_MARKS_KEY = "yuyouji_spot_marks_v1";
  const FOOD_STATE_KEY = "yuyouji_food_checklist_v1";
  const PLAN_STATE_KEY = "yuyouji_trip_plans_v1";
  const USER_REVIEWS_KEY = "yuyouji_user_reviews_v1";
  const REACTIONS_KEY = "yuyouji_reactions_v1";
  const BACKUP_KEYS = [
    "shanhai_travel_bookmarks_v1",
    "shanhai_travel_notes_v1",
    "yuyouji_visited_cities_v1",
    SPOT_MARKS_KEY,
    FOOD_STATE_KEY,
    PLAN_STATE_KEY,
    USER_REVIEWS_KEY,
    REACTIONS_KEY,
  ];

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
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

  // --- Spot & Food Checklist + Quick Add to Planner ---
  function getSpotMarks() {
    return loadJson(SPOT_MARKS_KEY, {});
  }

  function toggleSpotMark(cityId, spotName) {
    const map = getSpotMarks();
    const k = `${cityId}::${spotName}`;
    const cur = map[k];
    const next = cur === "want" ? "been" : cur === "been" ? "" : "want";
    if (next) map[k] = next;
    else delete map[k];
    saveJson(SPOT_MARKS_KEY, map);
    return next;
  }

  function getFoodMarks() {
    return loadJson(FOOD_STATE_KEY, {});
  }

  function toggleFoodMark(cityId, foodName) {
    const map = getFoodMarks();
    const k = `${cityId}::${foodName}`;
    const cur = map[k];
    const next = cur === "want" ? "eaten" : cur === "eaten" ? "" : "want";
    if (next) map[k] = next;
    else delete map[k];
    saveJson(FOOD_STATE_KEY, map);
    return next;
  }

  function quickAddToCityPlan(cityId, place, note, guides) {
    const plans = loadJson(PLAN_STATE_KEY, {});
    const g = guides[cityId];
    if (!plans[cityId]) {
      plans[cityId] = {
        numDays: 3,
        travelers: 2,
        days: { 1: [] },
        budget: {
          transport: 1600,
          hotelPerNight: g?.region === "港澳" ? 900 : 450,
          foodPerDay: g?.region === "港澳" ? 350 : 200,
          tickets: 300,
          localTransit: 150,
          shopping: 500,
        },
        packing: [],
      };
    }
    if (!plans[cityId].days) plans[cityId].days = { 1: [] };
    if (!plans[cityId].days[1]) plans[cityId].days[1] = [];
    const exists = plans[cityId].days[1].some((x) => x.place === place);
    if (!exists) {
      const hour = 9 + Math.min(12, plans[cityId].days[1].length * 2);
      plans[cityId].days[1].push({
        time: `${String(hour).padStart(2, "0")}:00`,
        place,
        note: note || "",
      });
      saveJson(PLAN_STATE_KEY, plans);
      return true;
    }
    return false;
  }

  // --- User Reviews & Helpful Reactions ---
  function getUserReviews(cityId) {
    const all = loadJson(USER_REVIEWS_KEY, {});
    return Array.isArray(all[cityId]) ? all[cityId] : [];
  }

  function addUserReview(cityId, review) {
    const all = loadJson(USER_REVIEWS_KEY, {});
    if (!Array.isArray(all[cityId])) all[cityId] = [];
    const entry = {
      id: `ur-${Date.now()}`,
      platform: "我的实测",
      author: "瑜游记旅友（本机）",
      rating: Number(review.rating) || 5,
      date: new Date().toISOString().slice(0, 10),
      topic: review.topic || "亲测记录",
      target: review.target,
      quote: review.quote,
      pros: review.pros ? [review.pros] : [],
      cons: review.cons ? [review.cons] : [],
      sourceLabel: "个人本机实测点评（可随时删除或导出备份）",
      isUserOwn: true,
    };
    all[cityId].unshift(entry);
    saveJson(USER_REVIEWS_KEY, all);
    return entry;
  }

  function deleteUserReview(cityId, id) {
    const all = loadJson(USER_REVIEWS_KEY, {});
    if (!Array.isArray(all[cityId])) return;
    all[cityId] = all[cityId].filter((r) => r.id !== id);
    saveJson(USER_REVIEWS_KEY, all);
  }

  function toggleReaction(key) {
    const map = loadJson(REACTIONS_KEY, {});
    map[key] = !map[key];
    saveJson(REACTIONS_KEY, map);
    return map[key];
  }

  function isReacted(key) {
    return !!loadJson(REACTIONS_KEY, {})[key];
  }

  // --- Personal Data JSON Backup Export / Import ---
  function exportUserDataJson() {
    const dump = {
      app: "yuyouji.app",
      exportedAt: new Date().toISOString(),
      data: {},
    };
    BACKUP_KEYS.forEach((k) => {
      const v = localStorage.getItem(k);
      if (v != null) dump.data[k] = JSON.parse(v);
    });
    const blob = new Blob([JSON.stringify(dump, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `yuyouji-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function importUserDataJson(file, onDone) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || "{}"));
        const data = parsed.data || {};
        let restored = 0;
        BACKUP_KEYS.forEach((k) => {
          if (data[k] !== undefined) {
            localStorage.setItem(k, JSON.stringify(data[k]));
            restored++;
          }
        });
        onDone(true, restored);
      } catch {
        onDone(false, 0);
      }
    };
    reader.readAsText(file);
  }

  // --- High-Res Canvas Travel Footprint Poster Generator (1080 x 1440) ---
  function generateFootprintPoster(manifest, visitedIds) {
    const destinations = manifest.destinations || [];
    const visitedSet = new Set(visitedIds || []);
    const visitedCities = destinations.filter((d) => visitedSet.has(d.id));
    const provinces = new Set(visitedCities.map((d) => d.province)).size;
    const pct = destinations.length ? Math.round((visitedCities.length / destinations.length) * 100) : 0;

    const canvas = document.createElement("canvas");
    canvas.width = 1080;
    canvas.height = 1440;
    const ctx = canvas.getContext("2d");

    // 1. Warm rice-paper background
    ctx.fillStyle = "#F7F4EC";
    ctx.fillRect(0, 0, 1080, 1440);

    // Subtle editorial double frame
    ctx.strokeStyle = "#D4C8B1";
    ctx.lineWidth = 4;
    ctx.strokeRect(42, 42, 996, 1356);
    ctx.strokeStyle = "#E8DFCE";
    ctx.lineWidth = 2;
    ctx.strokeRect(56, 56, 968, 1328);

    // 2. Top Cinnabar Seal + Brand Header
    ctx.fillStyle = "#B33A2B";
    roundRect(ctx, 96, 104, 86, 86, 16);
    ctx.fill();
    ctx.fillStyle = "#FFFDF8";
    ctx.font = 'bold 34px "Songti SC", "Noto Serif SC", serif';
    ctx.textAlign = "center";
    ctx.fillText("瑜游", 139, 160);

    ctx.textAlign = "left";
    ctx.fillStyle = "#1C1917";
    ctx.font = 'bold 54px "Songti SC", "Noto Serif SC", serif';
    ctx.fillText("瑜游记 · 山海足迹", 206, 152);
    ctx.fillStyle = "#78716C";
    ctx.font = '24px "PingFang SC", sans-serif';
    ctx.fillText("中国大陆与港澳旅行点亮报告  |  yuyouji.app", 206, 192);

    // Divider
    ctx.strokeStyle = "#1C1917";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(96, 232);
    ctx.lineTo(984, 232);
    ctx.stroke();

    // 3. Three KPI Blocks
    const kpis = [
      { num: `${visitedCities.length} / ${destinations.length}`, label: "已点亮城市" },
      { num: `${provinces}`, label: "覆盖省/特区" },
      { num: `${pct}%`, label: "山海探索度" },
    ];
    kpis.forEach((k, i) => {
      const bx = 96 + i * 304;
      ctx.fillStyle = "#FFFDF8";
      roundRect(ctx, bx, 266, 280, 142, 18);
      ctx.fill();
      ctx.strokeStyle = "#E4DCCB";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = i === 0 ? "#B33A2B" : i === 1 ? "#245B52" : "#B07A28";
      ctx.font = 'bold 50px "Songti SC", Georgia, serif';
      ctx.textAlign = "center";
      ctx.fillText(k.num, bx + 140, 336);
      ctx.fillStyle = "#57534E";
      ctx.font = '22px "PingFang SC", sans-serif';
      ctx.fillText(k.label, bx + 140, 380);
    });

    // 4. Mini Coordinate Map Canvas
    ctx.fillStyle = "#EFEAE0";
    roundRect(ctx, 96, 444, 888, 520, 22);
    ctx.fill();
    ctx.strokeStyle = "#DFD5C0";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Grid lines
    ctx.strokeStyle = "rgba(120,113,108,0.16)";
    ctx.lineWidth = 1;
    for (let gx = 180; gx < 960; gx += 120) {
      ctx.beginPath();
      ctx.moveTo(gx, 464);
      ctx.lineTo(gx, 944);
      ctx.stroke();
    }
    for (let gy = 520; gy < 940; gy += 100) {
      ctx.beginPath();
      ctx.moveTo(116, gy);
      ctx.lineTo(964, gy);
      ctx.stroke();
    }

    const minLng = 73, maxLng = 136, minLat = 17.5, maxLat = 54.5;
    destinations.forEach((d) => {
      if (!d.geo?.lat || !d.geo?.lng) return;
      const cx = 136 + ((d.geo.lng - minLng) / (maxLng - minLng)) * 808;
      const cy = 480 + ((maxLat - d.geo.lat) / (maxLat - minLat)) * 448;
      const isV = visitedSet.has(d.id);
      if (isV) {
        ctx.beginPath();
        ctx.arc(cx, cy, 16, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(179,58,43,0.18)";
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(cx, cy, isV ? 9 : 5, 0, Math.PI * 2);
      ctx.fillStyle = isV ? "#B33A2B" : d.status !== "planned" ? "#245B52" : "#B8B0A2";
      ctx.fill();
      ctx.strokeStyle = "#FFFDF8";
      ctx.lineWidth = 2;
      ctx.stroke();

      if (isV || d.status !== "planned") {
        ctx.fillStyle = isV ? "#1C1917" : "#57534E";
        ctx.font = `${isV ? "bold 20px" : "16px"} "PingFang SC", sans-serif`;
        ctx.textAlign = "left";
        ctx.fillText(d.name, cx + 13, cy + 6);
      }
    });

    // 5. Visited Cities Pill Cloud
    ctx.textAlign = "left";
    ctx.fillStyle = "#1C1917";
    ctx.font = 'bold 28px "Songti SC", serif';
    ctx.fillText("已点亮的山海坐标：", 96, 1024);

    if (!visitedCities.length) {
      ctx.fillStyle = "#78716C";
      ctx.font = '24px "PingFang SC", sans-serif';
      ctx.fillText("尚未点亮城市，快去 map.yuyouji.app 勾选你走过的地方吧！", 96, 1076);
    } else {
      let x = 96, y = 1058;
      ctx.font = '24px "PingFang SC", sans-serif';
      visitedCities.slice(0, 20).forEach((d) => {
        const label = `👣 ${d.name}`;
        const w = ctx.measureText(label).width + 36;
        if (x + w > 980) {
          x = 96;
          y += 58;
        }
        if (y > 1250) return;
        ctx.fillStyle = "#FAF2E2";
        roundRect(ctx, x, y, w, 44, 22);
        ctx.fill();
        ctx.strokeStyle = "#D8B372";
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = "#6B450D";
        ctx.fillText(label, x + 18, y + 30);
        x += w + 14;
      });
    }

    // 6. Editorial Footer
    ctx.strokeStyle = "#E4DCCB";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(96, 1300);
    ctx.lineTo(984, 1300);
    ctx.stroke();

    ctx.fillStyle = "#57534E";
    ctx.font = '22px "Songti SC", serif';
    ctx.textAlign = "left";
    ctx.fillText("「读万卷书，行万里路，记录每一座有温度的中国城市」", 96, 1348);
    ctx.textAlign = "right";
    ctx.fillStyle = "#B33A2B";
    ctx.font = 'bold 22px ui-monospace, Menlo, monospace';
    ctx.fillText(`map.yuyouji.app · ${new Date().toISOString().slice(0, 10)}`, 984, 1348);

    return canvas.toDataURL("image/png");
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // --- Discover Interactive Studio (Matchmaker + City PK + Data Backup) ---
  const VIBE_KEYWORDS = {
    history: ["古都", "人文", "唐楼", "城墙", "古建", "石窟", "故宫", "胡同", "晋商", "丝路", "宋元", "书院", "博物馆"],
    food: ["美食", "碳水", "茶餐厅", "火锅", "早茶", "夜市", "宵夜", "面", "小吃", "双皮奶", "沙茶面", "功夫茶"],
    city: ["维港", "摩登", "夜景", "天际线", "电车", "洋房", "立体", "霓虹", "都会", "Citywalk"],
    nature: ["山海", "西湖", "洱海", "漓江", "海风", "大漠", "冰雪", "离岛", "苍山", "竹筏", "日光"],
    town: ["古村", "古城", "古镇", "水墨", "陶艺", "慢生活", "牌坊", "慢时光", "渔村"],
  };

  function renderDiscoverWidgets(mountEl, ctx) {
    const { manifest, guides, onOpenGuide, showToast } = ctx;
    const destinations = manifest.destinations || [];
    const unlocked = destinations.filter((d) => guides[d.id]);

    const mState = {
      vibe: "history",
      days: "3-4",
      onlyUnlocked: false,
      luckyPick: null,
      pkLeft: unlocked[0]?.id || "hong-kong",
      pkRight: unlocked[1]?.id || unlocked[0]?.id || "xian",
    };

    function scoreCity(d) {
      let score = 55;
      const g = guides[d.id];
      const text = `${d.name} ${d.tagline} ${d.region} ${g?.overview || ""} ${(g?.hero?.tags || []).join(" ")}`;
      const kws = VIBE_KEYWORDS[mState.vibe] || [];
      kws.forEach((kw) => {
        if (text.includes(kw)) score += 11;
      });
      if (mState.days === "1-2" && d.mode === "single-day") score += 14;
      if (mState.days === "3-4" && d.mode === "multi-day") score += 12;
      if (mState.days === "5+" && d.mode === "multi-day") score += 15;
      if (g) score += 10;
      return Math.min(99, score);
    }

    async function hydratePkWeather() {
      const ids = [mState.pkLeft, mState.pkRight];
      ids.forEach(async (cid, idx) => {
        const slot = document.getElementById(`pk-weather-${idx}`);
        const d = destinations.find((x) => x.id === cid);
        if (!slot || !d?.geo?.lat) return;
        const w = await window.TravelApiConnectors.fetchWeather(d.geo.lat, d.geo.lng);
        if (w && document.getElementById(`pk-weather-${idx}`)) {
          const aq = w.airQuality ? ` · AQI ${w.airQuality.aqi}(${w.airQuality.level})` : "";
          document.getElementById(`pk-weather-${idx}`).textContent = `${w.current.icon} ${w.current.temp}°C ${w.current.label}${aq}`;
        }
      });
    }

    function render() {
      const pool = mState.onlyUnlocked ? unlocked : destinations;
      const topMatches = pool
        .map((d) => ({ dest: d, score: scoreCity(d) }))
        .sort((a, b) => b.score - a.score)
        .slice(0, 3);

      const leftG = guides[mState.pkLeft];
      const rightG = guides[mState.pkRight];

      mountEl.innerHTML = `
        <div class="interactive-duo-grid">
          <!-- 1. Smart Destination Matchmaker + Lucky Spin -->
          <div class="interactive-panel">
            <div class="interactive-panel-head">
              <div>
                <span class="section-kicker">INTERACTIVE MATCHMAKER</span>
                <h3>🎯 下一站去哪？智能选城与盲盒摇一站</h3>
              </div>
              <button class="btn primary btn-sm" id="luckySpinBtn">🎲 盲盒摇一站</button>
            </div>

            <div class="matcher-controls">
              <div class="matcher-row">
                <span class="matcher-label">想看什么氛围：</span>
                ${[
                  ["history", "🏛️ 人文历史"],
                  ["food", "🍜 碳水美食"],
                  ["city", "🌃 摩登夜景"],
                  ["nature", "🏔️ 山海慢游"],
                  ["town", "🏮 古镇发呆"],
                ]
                  .map(
                    ([k, lbl]) =>
                      `<button class="filter-pill ${mState.vibe === k ? "active" : ""}" data-mvibe="${k}">${lbl}</button>`
                  )
                  .join("")}
              </div>
              <div class="matcher-row">
                <span class="matcher-label">假期时长：</span>
                ${[
                  ["1-2", "周末 1–2 天"],
                  ["3-4", "小长假 3–4 天"],
                  ["5+", "深度 5 天+"],
                ]
                  .map(
                    ([k, lbl]) =>
                      `<button class="filter-pill ${mState.days === k ? "active" : ""}" data-mdays="${k}">${lbl}</button>`
                  )
                  .join("")}
                <label class="inline-check">
                  <input type="checkbox" id="matchOnlyUnlocked" ${mState.onlyUnlocked ? "checked" : ""} />
                  <span>仅看已上线</span>
                </label>
              </div>
            </div>

            ${
              mState.luckyPick
                ? `<div class="lucky-result-banner">
                    <div>🎲 <strong>盲盒摇中：${esc(mState.luckyPick.name)}</strong>（${esc(mState.luckyPick.region)} · ${esc(mState.luckyPick.tagline)}）</div>
                    <button class="btn primary btn-xs" data-match-go="${esc(mState.luckyPick.id)}">立刻查看 →</button>
                  </div>`
                : ""
            }

            <div class="match-results-list">
              ${topMatches
                .map(
                  ({ dest, score }, i) => `
                <div class="match-row">
                  <div class="match-rank">#${i + 1}</div>
                  <div class="match-info">
                    <div class="match-title">
                      <strong>${esc(dest.name)}</strong>
                      <span class="dest-region-tag">${esc(dest.region)}</span>
                      <span class="match-score">契合度 ${score}%</span>
                    </div>
                    <div class="match-tag">${esc(dest.tagline)}</div>
                  </div>
                  <button class="btn ghost btn-xs" data-match-go="${esc(dest.id)}">${guides[dest.id] ? "读攻略" : "看蓝图"}</button>
                </div>`
                )
                .join("")}
            </div>
          </div>

          <!-- 2. City vs City Live PK -->
          <div class="interactive-panel">
            <div class="interactive-panel-head">
              <div>
                <span class="section-kicker">LIVE CITY VS CITY</span>
                <h3>⚔️ 双城实时 PK 对比器</h3>
              </div>
            </div>

            ${
              unlocked.length < 2
                ? `<div class="empty-live-box">已上线 2 座及以上城市后自动开启双城对比。</div>`
                : `
              <div class="pk-selectors">
                <select id="pkLeftSelect" class="api-input" style="margin:0;">
                  ${unlocked.map((d) => `<option value="${esc(d.id)}" ${d.id === mState.pkLeft ? "selected" : ""}>${esc(d.name)}（${esc(d.region)}）</option>`).join("")}
                </select>
                <span class="pk-vs-badge">VS</span>
                <select id="pkRightSelect" class="api-input" style="margin:0;">
                  ${unlocked.map((d) => `<option value="${esc(d.id)}" ${d.id === mState.pkRight ? "selected" : ""}>${esc(d.name)}（${esc(d.region)}）</option>`).join("")}
                </select>
              </div>

              <div class="pk-table">
                <div class="pk-row"><span>实时天气 / 空气</span><strong id="pk-weather-0">加载中…</strong><strong id="pk-weather-1">加载中…</strong></div>
                <div class="pk-row"><span>连载进度</span><span>${leftG.status === "completed" ? "✅ 已完结" : `✍️ ${leftG.currentStage}/${leftG.totalStages}`}</span><span>${rightG.status === "completed" ? "✅ 已完结" : `✍️ ${rightG.currentStage}/${rightG.totalStages}`}</span></div>
                <div class="pk-row"><span>参考日均预算</span><span>${esc((leftG.quickFacts?.budgetPerDay || "").split("（")[0])}</span><span>${esc((rightG.quickFacts?.budgetPerDay || "").split("（")[0])}</span></div>
                <div class="pk-row"><span>核心打卡点</span><strong>${(leftG.landmarks?.items || []).length} 处</strong><strong>${(rightG.landmarks?.items || []).length} 处</strong></div>
                <div class="pk-row"><span>地道美食老店</span><strong>${(leftG.foods?.items || []).length} 家</strong><strong>${(rightG.foods?.items || []).length} 家</strong></div>
                <div class="pk-row"><span>多平台真实口碑</span><strong>${(leftG.reviews?.items || []).length} 组</strong><strong>${(rightG.reviews?.items || []).length} 组</strong></div>
                <div class="pk-row"><span>最佳季节</span><span>${esc((leftG.quickFacts?.bestSeason || "").split("（")[0])}</span><span>${esc((rightG.quickFacts?.bestSeason || "").split("（")[0])}</span></div>
              </div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:12px;">
                <button class="btn ghost btn-sm" data-match-go="${esc(leftG.id)}">打开 ${esc(leftG.name)} →</button>
                <button class="btn ghost btn-sm" data-match-go="${esc(rightG.id)}">打开 ${esc(rightG.name)} →</button>
              </div>`
            }
          </div>
        </div>

        <!-- 3. Portable Personal Data Backup Bar -->
        <div class="backup-bar">
          <div>
            <strong>💾 个人旅行资产同步（收藏、足迹、想吃清单、行程与自写点评）</strong>
            <div style="font-size:12px;color:var(--ink-muted);">支持一键导出 JSON 文件，在 iPhone 和电脑之间随时无损迁移你的旅行记录。</div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn ghost btn-sm" id="exportPersonalDataBtn">📤 导出备份 JSON</button>
            <label class="btn ghost btn-sm" style="cursor:pointer;">
              📥 导入恢复
              <input type="file" id="importPersonalDataInput" accept="application/json" hidden />
            </label>
          </div>
        </div>
      `;

      mountEl.querySelectorAll("[data-mvibe]").forEach((btn) =>
        btn.addEventListener("click", () => {
          mState.vibe = btn.dataset.mvibe;
          render();
        })
      );
      mountEl.querySelectorAll("[data-mdays]").forEach((btn) =>
        btn.addEventListener("click", () => {
          mState.days = btn.dataset.mdays;
          render();
        })
      );
      document.getElementById("matchOnlyUnlocked")?.addEventListener("change", (e) => {
        mState.onlyUnlocked = e.target.checked;
        render();
      });
      document.getElementById("luckySpinBtn")?.addEventListener("click", () => {
        const list = mState.onlyUnlocked ? unlocked : destinations;
        mState.luckyPick = list[Math.floor(Math.random() * list.length)];
        showToast(`🎲 盲盒摇中：${mState.luckyPick.name}！`);
        render();
      });
      mountEl.querySelectorAll("[data-match-go]").forEach((btn) =>
        btn.addEventListener("click", () => onOpenGuide(btn.dataset.matchGo))
      );
      document.getElementById("pkLeftSelect")?.addEventListener("change", (e) => {
        mState.pkLeft = e.target.value;
        render();
      });
      document.getElementById("pkRightSelect")?.addEventListener("change", (e) => {
        mState.pkRight = e.target.value;
        render();
      });
      document.getElementById("exportPersonalDataBtn")?.addEventListener("click", () => {
        exportUserDataJson();
        showToast("✅ 已导出个人旅行数据备份 JSON");
      });
      document.getElementById("importPersonalDataInput")?.addEventListener("change", (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        importUserDataJson(f, (ok, count) => {
          showToast(ok ? `✅ 成功恢复 ${count} 项旅行数据，正在刷新…` : "⚠️ 备份文件格式无效");
          if (ok) setTimeout(() => window.location.reload(), 800);
        });
      });

      hydratePkWeather();
    }

    render();
  }

  window.TravelInteractive = {
    getSpotMarks,
    toggleSpotMark,
    getFoodMarks,
    toggleFoodMark,
    quickAddToCityPlan,
    getUserReviews,
    addUserReview,
    deleteUserReview,
    toggleReaction,
    isReacted,
    exportUserDataJson,
    importUserDataJson,
    generateFootprintPoster,
    renderDiscoverWidgets,
  };
})();
