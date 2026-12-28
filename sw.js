/**
 * 山海行纪 · PWA Service Worker
 * 策略：
 * - 页面与攻略数据包（index.html, data/bundle.js, data/manifest.json）：网络优先（保证上线即见每日最新攻略），断网自动读取离线缓存
 * - 样式、脚本与本地图片（css/, js/, assets/）：缓存优先 + 后台静默更新，高铁/飞机离线丝滑浏览
 * - /api/* 与外部跨域接口：直连网络，不污染离线缓存
 */

const CACHE_VERSION = "shanhai-v20261228-2036";
const CITY_PACK_CACHE = "yuyouji-city-packs-v1";
const PRECACHE_ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./css/styles.css?v=20261228-p3",
  "./vendor/three.min.js",
  "./js/icons.js",
  "./js/api-connectors.js",
  "./js/globe3d.js",
  "./js/route-map.js?v=20261228-p3",
  "./js/interactive.js",
  "./js/subapps.js?v=20261228-p3",
  "./js/app.js?v=20261228-p3",
  "./data/bundle.js",
  "./assets/textures/earth-day.jpg",
  "./assets/textures/earth-night.jpg",
  "./assets/textures/earth-bump.jpg",
  "./assets/icons/icon-192.png",
  "./assets/icons/icon-512.png",
  "./assets/icons/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) => cache.addAll(PRECACHE_ASSETS).catch(() => null))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("shanhai-") && k !== CACHE_VERSION && k !== CITY_PACK_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  // Only handle same-origin assets; bypass /api/* live endpoints
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) {
    return;
  }

  const isFreshData =
    !url.pathname.includes("/vendor/") &&
    (url.pathname === "/" ||
      url.pathname.endsWith("/") ||
      url.pathname.endsWith(".html") ||
      url.pathname.endsWith(".js") ||
      url.pathname.endsWith(".css") ||
      url.pathname.includes("/data/") ||
      url.pathname.endsWith(".webmanifest"));

  if (isFreshData) {
    // Network-first so daily published guides appear immediately when online
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE_VERSION).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() =>
          caches
            .match(req)
            .then((cached) => cached || caches.match(req, { ignoreSearch: true }))
            .then((cached) => cached || caches.match("./index.html"))
        )
    );
    return;
  }

  // Stale-while-revalidate for static assets & images (preserve offline city pack hits)
  event.respondWith(
    caches
      .match(req)
      .then((cached) => cached || caches.match(req, { ignoreSearch: true }))
      .then((cached) => {
        const networkFetch = fetch(req)
          .then((res) => {
            if (res && res.status === 200) {
              const copy = res.clone();
              caches.open(CACHE_VERSION).then((c) => c.put(req, copy));
            }
            return res;
          })
          .catch(() => cached);
        return cached || networkFetch;
      })
  );
});
