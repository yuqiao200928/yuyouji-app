/**
 * 瑜游记 · Android / iOS 原生桥接、云端 API 转发与 5 小时自动热更新引擎
 *
 * 核心能力：
 * 1. 启动秒开离线包：随包内置最新攻略数据、42+ 实景照片、本地 Three.js 3D 地球与 3D 建筑模型，飞机/高铁无网也能畅游。
 * 2. 原生 API 透明云端转发：在 Capacitor 原生壳内，自动将相对路径 `/api/*` 与 `/api/wiki/image` 转发至
 *    `https://yuyouji.app/api/*`，免填 Key 即享云端高德评分/商户实拍、Unsplash 摄影、实时天气/AQI 与汇率。
 * 3. 自动云端内容热更新：每次启动及从后台切回前台时，静默检查 `https://yuyouji.app/data/manifest.json`；
 *    只要每 5 小时定时任务发布了新城市（宏村/澳门/成都…）或新阶段，自动拉取最新攻略数据并提示一键刷新，无需重装 App！
 * 4. 原生交互增强：Android 物理返回键支持、外部链接调用系统浏览器打开。
 */

(function () {
  const HOT_DATA_KEY = "shanhai_hot_atlas_bundle_v1";
  const HOT_VERSION_KEY = "shanhai_hot_atlas_built_at_v1";
  const CITY_PACK_CACHE = "yuyouji-city-packs-v1";

  const cfg = window.SHANHAI_MOBILE_CONFIG || {
    remoteBaseUrl: "https://yuyouji.app",
    enableDailyHotUpdate: true,
  };
  const REMOTE_BASE = (cfg.remoteBaseUrl || "https://yuyouji.app").replace(/\/+$/, "");

  const isNativeShell =
    Boolean(window.Capacitor?.isNativePlatform?.()) ||
    window.location.protocol === "capacitor:" ||
    (window.location.hostname === "localhost" && !window.location.port);

  // 1. 原生壳内自动将相对 /api/* 请求转发至 https://yuyouji.app/api/*（解锁高德/Unsplash/天气/维基边缘代理）
  if (isNativeShell && REMOTE_BASE && typeof window.fetch === "function") {
    const origFetch = window.fetch.bind(window);
    window.fetch = function (input, init) {
      if (typeof input === "string" && input.startsWith("/api/")) {
        return origFetch(`${REMOTE_BASE}${input}`, init);
      }
      if (input && typeof input === "object" && typeof input.url === "string") {
        try {
          const u = new URL(input.url);
          if (u.origin === window.location.origin && u.pathname.startsWith("/api/")) {
            return origFetch(`${REMOTE_BASE}${u.pathname}${u.search}`, init);
          }
        } catch {}
      }
      return origFetch(input, init);
    };

    // 自动修正动态插入的 <img src="/api/wiki/image?..."> 为绝对云端地址
    const rewriteApiImages = (root) => {
      if (!root || !root.querySelectorAll) return;
      root.querySelectorAll('img[src^="/api/"]').forEach((img) => {
        const raw = img.getAttribute("src");
        if (raw && raw.startsWith("/api/")) {
          img.setAttribute("src", `${REMOTE_BASE}${raw}`);
        }
      });
    };
    window.addEventListener("DOMContentLoaded", () => {
      const obs = new MutationObserver((muts) => {
        for (const m of muts) {
          m.addedNodes.forEach((n) => {
            if (n.nodeType === 1) {
              if (n.tagName === "IMG" && (n.getAttribute("src") || "").startsWith("/api/")) {
                n.setAttribute("src", `${REMOTE_BASE}${n.getAttribute("src")}`);
              } else {
                rewriteApiImages(n);
              }
            }
          });
        }
      });
      obs.observe(document.body, { childList: true, subtree: true });
    });

    // Slim First-Install Fallback: unbundled assets/images/real/* try offline city pack cache first,
    // then transparently stream from https://yuyouji.app/assets/images/...
    window.addEventListener(
      "error",
      (event) => {
        const el = event.target;
        if (!el || el.tagName !== "IMG") return;
        const rawSrc = el.getAttribute("src") || "";
        if (!rawSrc || /^https?:\/\//i.test(rawSrc) || /^blob:/i.test(rawSrc) || /^data:/i.test(rawSrc)) return;
        if (!rawSrc.includes("assets/images/")) return;
        if (el.dataset.remoteFallback === "1") return;
        el.dataset.remoteFallback = "1";

        const relPath = rawSrc.replace(/^\.?\//, "");
        const remoteUrl = `${REMOTE_BASE}/${relPath}`;
        if ("caches" in window) {
          caches
            .open(CITY_PACK_CACHE)
            .then((cache) =>
              cache
                .match(remoteUrl)
                .then((hit) => hit || cache.match(`/${relPath}`))
                .then((hit) => hit || cache.match(rawSrc))
            )
            .then((hit) => {
              if (hit) {
                return hit.blob().then((blob) => {
                  const objUrl = URL.createObjectURL(blob);
                  el.src = objUrl;
                });
              }
              el.src = remoteUrl;
            })
            .catch(() => {
              el.src = remoteUrl;
            });
        } else {
          el.src = remoteUrl;
        }
      },
      true
    );
  }

  // 2. 启动前优先应用已缓存的云端热更新数据包（若比随包内置版本更新）
  try {
    const cachedRaw = localStorage.getItem(HOT_DATA_KEY);
    if (cachedRaw) {
      const parsed = JSON.parse(cachedRaw);
      const localBuilt = window.TRAVEL_ATLAS_DATA?.manifest?.stats?.builtAt || "";
      const cachedBuilt = parsed?.manifest?.stats?.builtAt || "";
      if (parsed?.manifest && parsed?.guides && cachedBuilt > localBuilt) {
        window.TRAVEL_ATLAS_DATA = parsed;
      }
    }
  } catch {
    // 缓存异常时自动回退随包内置数据
  }

  let checking = false;
  async function checkDailyHotUpdate() {
    if (checking || !cfg.enableDailyHotUpdate || !REMOTE_BASE) return;
    if (navigator.onLine === false) return;
    checking = true;

    try {
      const res = await fetch(`${REMOTE_BASE}/data/manifest.json?ts=${Date.now()}`, { cache: "no-store" });
      if (!res.ok) return;
      const remoteManifest = await res.json();
      const remoteBuilt = remoteManifest?.stats?.builtAt || "";
      const currentBuilt = window.TRAVEL_ATLAS_DATA?.manifest?.stats?.builtAt || "";
      if (!remoteBuilt || remoteBuilt <= currentBuilt) return;

      const unlocked = (remoteManifest.destinations || []).filter((d) => d.status !== "planned");
      for (const d of remoteManifest.destinations || []) {
        if (d.heroImage && !/^https?:\/\//.test(d.heroImage)) {
          d.heroImage = `${REMOTE_BASE}/${d.heroImage.replace(/^\/+/, "")}`;
        }
        if (d.coverImage && !/^https?:\/\//.test(d.coverImage)) {
          d.coverImage = `${REMOTE_BASE}/${d.coverImage.replace(/^\/+/, "")}`;
        }
      }
      const guides = {};
      await Promise.all(
        unlocked.map(async (d) => {
          const gRes = await fetch(`${REMOTE_BASE}/data/guides/${encodeURIComponent(d.id)}.json?ts=${Date.now()}`, {
            cache: "no-store",
          });
          if (gRes.ok) {
            const gData = await gRes.json();
            if (gData.hero?.image && !/^https?:\/\//.test(gData.hero.image)) {
              gData.hero.image = `${REMOTE_BASE}/${gData.hero.image.replace(/^\/+/, "")}`;
            }
            for (const list of [
              gData.historyAndCulture?.culturalThemes || [],
              gData.landmarks?.items || [],
              gData.foods?.items || [],
            ]) {
              for (const item of list) {
                if (item.image && !/^https?:\/\//.test(item.image)) {
                  item.image = `${REMOTE_BASE}/${item.image.replace(/^\/+/, "")}`;
                }
              }
            }
            guides[d.id] = gData;
          }
        })
      );

      if (Object.keys(guides).length) {
        const nextBundle = { manifest: remoteManifest, guides };
        localStorage.setItem(HOT_DATA_KEY, JSON.stringify(nextBundle));
        localStorage.setItem(HOT_VERSION_KEY, remoteBuilt);
        showHotUpdateBanner(remoteManifest.changelog?.[0]?.cityName || "新城市攻略");
      }
    } catch {
      // 网络不可达时静默忽略
    } finally {
      checking = false;
    }
  }

  function showHotUpdateBanner(cityName) {
    if (document.getElementById("hotUpdateBar")) return;
    const bar = document.createElement("div");
    bar.id = "hotUpdateBar";
    bar.style.cssText =
      "position:fixed;left:16px;right:16px;bottom:76px;z-index:130;background:#b33a2b;color:#fffdf8;" +
      "padding:12px 16px;border-radius:12px;display:flex;justify-content:space-between;align-items:center;" +
      "gap:10px;box-shadow:0 12px 30px rgba(0,0,0,0.22);font-size:13px;";
    bar.innerHTML =
      `<span>✨ 已同步云端最新攻略（${String(cityName).replace(/[<>&"]/g, "")}）</span>` +
      `<button id="reloadHotUpdateBtn" style="border:none;background:#fffdf8;color:#b33a2b;font-weight:700;padding:6px 12px;border-radius:8px;cursor:pointer;">立即查看</button>`;
    document.body.appendChild(bar);
    document.getElementById("reloadHotUpdateBtn")?.addEventListener("click", () => window.location.reload());
  }

  function initCapacitorPlugins() {
    const cap = window.Capacitor;
    if (!cap || !cap.isNativePlatform || !cap.isNativePlatform()) return;

    const plugins = cap.Plugins || {};
    if (plugins.App?.addListener) {
      plugins.App.addListener("backButton", ({ canGoBack }) => {
        const lb = document.getElementById("lightbox");
        const apiModal = document.getElementById("apiModal");
        const installModal = document.getElementById("installModal");
        if (lb && !lb.hidden) lb.hidden = true;
        else if (apiModal && !apiModal.hidden) apiModal.hidden = true;
        else if (installModal && !installModal.hidden) installModal.hidden = true;
        else if (canGoBack) window.history.back();
        else plugins.App.minimizeApp?.();
      });

      // 从后台切回 App 时自动检查最新 5 小时攻略热更新
      plugins.App.addListener("appStateChange", ({ isActive }) => {
        if (isActive) checkDailyHotUpdate();
      });
    }

    if (plugins.Browser?.open) {
      document.addEventListener("click", (e) => {
        const a = e.target.closest("a[href^='http']");
        if (!a) return;
        e.preventDefault();
        plugins.Browser.open({ url: a.href });
      });
    }
  }

  window.addEventListener("DOMContentLoaded", () => {
    initCapacitorPlugins();
    setTimeout(checkDailyHotUpdate, 2200);
  });
})();
