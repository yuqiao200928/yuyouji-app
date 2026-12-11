/**
 * 山海行纪 · Vercel Serverless API 代理适配器
 * 复用 functions/api/[[path]].js 的完整边缘逻辑，部署至 Vercel 时零额外配置直接生效。
 */

import { onRequest } from "../functions/api/[[path]].js";

export const config = {
  runtime: "edge",
};

export default async function handler(request) {
  return onRequest({
    request,
    env: {
      AMAP_API_KEY: process.env.AMAP_API_KEY || "",
      GOOGLE_PLACES_API_KEY: process.env.GOOGLE_PLACES_API_KEY || "",
      TRIPADVISOR_API_KEY: process.env.TRIPADVISOR_API_KEY || "",
      UNSPLASH_ACCESS_KEY: process.env.UNSPLASH_ACCESS_KEY || "",
      PEXELS_API_KEY: process.env.PEXELS_API_KEY || "",
    },
  });
}
