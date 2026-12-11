/**
 * 瑜游记 (yuyouji.app) · Cloudflare Pages 多级域名边缘路由中间件
 *
 * 支持：
 * - www.yuyouji.app       -> 301 永久重定向至 https://yuyouji.app
 * - api.yuyouji.app       -> 裸路径 (/guides, /foods, /landmarks, /weather, /fx, /status, /ping 等) 直接调用 API 边缘处理器返回 JSON
 *                            浏览器访问根路径 / 时展示可视化开放 API 控制台页面
 * - map / food / plan / hk / xian 等子域名 -> 共享同一套静态资产与 /api/*，由前端按 hostname 自动渲染对应独立子站
 */

import { onRequest as handleApiRequest } from "./api/[[path]].js";

const API_SUBDOMAIN_PATHS = [
  "status",
  "ping",
  "weather",
  "fx",
  "guides",
  "foods",
  "landmarks",
  "wiki/",
  "amap/",
  "google/",
  "tripadvisor/",
  "unsplash",
  "pexels",
];

export async function onRequest(context) {
  const { request, next } = context;
  const url = new URL(request.url);
  const host = url.hostname.toLowerCase();

  // 1. www.yuyouji.app -> 301 redirect to apex https://yuyouji.app
  if (host === "www.yuyouji.app") {
    const target = `https://yuyouji.app${url.pathname}${url.search}`;
    return Response.redirect(target, 301);
  }

  // 2. api.yuyouji.app clean REST paths (/guides, /weather, /fx, /foods, /landmarks...) -> invoke API handler directly
  if (host === "api.yuyouji.app" && !url.pathname.startsWith("/api/")) {
    const trimmed = url.pathname.replace(/^\/+/, "");
    const matchesApi = API_SUBDOMAIN_PATHS.some(
      (prefix) => trimmed === prefix || trimmed.startsWith(prefix.endsWith("/") ? prefix : `${prefix}/`)
    );
    if (matchesApi) {
      const rewritten = new URL(request.url);
      rewritten.pathname = `/api/${trimmed}`;
      return handleApiRequest({
        ...context,
        request: new Request(rewritten.toString(), request),
      });
    }
  }

  // 3. Clean path aliases (/map, /food, /plan, /api-docs, /hk, /xian) -> serve index.html
  if (["/map", "/food", "/plan", "/api-docs", "/hk", "/xian"].includes(url.pathname)) {
    const rewritten = new URL(request.url);
    rewritten.pathname = "/index.html";
    return context.env.ASSETS.fetch(new Request(rewritten.toString(), request));
  }

  return next();
}
