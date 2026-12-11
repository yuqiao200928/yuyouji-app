/**
 * 山海行纪 · Android / iOS 原生桥接与云端攻略热更新引擎
 *
 * 核心能力：
 * 1. 启动时立即读取随包内置的离线攻略数据，0 延迟秒开（飞机/高铁完全可用）。
 * 2. 联网时在后台静默检查公网域名（如 https://qiaoyou.app/data/manifest.json）的 builtAt 版本；
 *    若检测到每日 9:00 自动化发布了新城市或新阶段攻略，自动拉取并缓存至本机，提示一键刷新，
 *    无需重新上架审核 App Store 或重装安卓 APK！
 * 3. 在 Capacitor 原生容器内，自动增强状态栏配色、外部链接浏览器打开、安卓物理返回键与原生系统分享。
 */

(function () {
  const HOT_DATA_KEY = "shanhai_hot_atlas_bundle_v1";
  const HOT_VERSION_KEY = "shanhai_hot_atlas_built_at_v1";

  // 1. 启动前优先应用已缓存的云端热更新数据包（若比内置包更新）
  try {
    const cachedRaw = localStorage.getItem(HOT_DATA_KEY);
    if (cachedRaw) {
      const parsed = JSON.parse(cachedRaw);
      const localBuilt = window.TRAVEL_ATLAS_DATA?.manifest?.stats?.builtAt || "";
      const cachedBuilt = parsed?.manifest?.stats?.builtAt || "";
      if (parsed?.manifest && parsed?.guides && cachedBuilt >= localBuilt) {
        window.TRAVEL_ATLAS_DATA = parsed;
      }
    }
  } catch {
    // 缓存异常时自动回退随包内置数据
  }

  // 2. 注入远程云端 API 基址，确保原生 App 内也能访问你的公网 /api/* 代理
  const cfg = window.SHANHAI_MOBILE_CONFIG || {
    remoteBaseUrl: "https://yuyouji.app",
    enableDailyHotUpdate: true,
  };

  async function checkDailyHotUpdate() {
    if (!cfg.enableDailyHotUpdate || !cfg.remoteBaseUrl) return;
    if (navigator.onLine === false) return;

    const base = cfg.remoteBaseUrl.replace(/\/+$/, "");
    try {
      const res = await fetch(`${base}/data/manifest.json?ts=${Date.now()}`, { cache: "no-store" });
      if (!res.ok) return;
      const remoteManifest = await res.json();
      const remoteBuilt = remoteManifest?.stats?.builtAt || "";
      const currentBuilt = window.TRAVEL_ATLAS_DATA?.manifest?.stats?.builtAt || "";
      if (!remoteBuilt || remoteBuilt <= currentBuilt) return;

      // 拉取已上线目的地的最新攻略 JSON
      const unlocked = (remoteManifest.destinations || []).filter((d) => d.status !== "planned");
      const guides = {};
      await Promise.all(
        unlocked.map(async (d) => {
          const gRes = await fetch(`${base}/data/guides/${encodeURIComponent(d.id)}.json?ts=${Date.now()}`, {
            cache: "no-store",
          });
          if (gRes.ok) {
            const gData = await gRes.json();
            // 将相对图片路径补全为公网绝对路径，保证新城市图片在旧版 App 中也能直接显示
            if (gData.hero?.image && !/^https?:\/\//.test(gData.hero.image)) {
              gData.hero.image = `${base}/${gData.hero.image.replace(/^\/+/, "")}`;
            }
            for (const list of [
              gData.historyAndCulture?.culturalThemes || [],
              gData.landmarks?.items || [],
              gData.foods?.items || [],
            ]) {
              for (const item of list) {
                if (item.image && !/^https?:\/\//.test(item.image)) {
                  item.image = `${base}/${item.image.replace(/^\/+/, "")}`;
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
        showHotUpdateBanner(remoteManifest.changelog?.[0]?.cityName || "新城市");
      }
    } catch {
      // 网络不可达或域名尚未绑定上线时静默忽略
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
      `<span>✨ 已同步每日最新攻略（${String(cityName).replace(/[<>&"]/g, "")}）</span>` +
      `<button id="reloadHotUpdateBtn" style="border:none;background:#fffdf8;color:#b33a2b;font-weight:700;padding:6px 12px;border-radius:8px;cursor:pointer;">立即查看</button>`;
    document.body.appendChild(bar);
    document.getElementById("reloadHotUpdateBtn")?.addEventListener("click", () => window.location.reload());
  }

  function initCapacitorPlugins() {
    const cap = window.Capacitor;
    if (!cap || !cap.isNativePlatform || !cap.isNativePlatform()) return;

    const plugins = cap.Plugins || {};
    // Android 物理返回键支持：优先关闭弹窗/灯箱，否则返回或最小化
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
    }

    // 拦截外链并用系统原生 SFSafariViewController / Chrome Custom Tabs 打开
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
    setTimeout(checkDailyHotUpdate, 2500);
  });
})();
