#!/usr/bin/env python3
"""
山海行纪 · 本地静态站 + 零依赖多平台 API 代理服务
运行方式：python3 scripts/server.py [port]  （默认 http://127.0.0.1:8765）

支持免 Key 实时接口：
  - Open-Meteo 实时天气与 5 日预报（/api/weather）
  - 实时汇率查询 HKD/MOP <-> CNY（/api/fx）
  - Wikipedia / Wikimedia Commons 百科与实景图（/api/wiki/summary, /api/wiki/photo）

支持可选 API Key 代理（彻底解决浏览器 CORS 限制，不暴露服务端密钥）：
  - 高德地图 Web 服务 API（/api/amap/poi）
  - Google Places API New（/api/google/reviews, /api/google/photo）
  - TripAdvisor Content API（/api/tripadvisor/reviews）
  - Unsplash / Pexels 图库（/api/unsplash, /api/pexels）
  - 一键连通性检测（/api/status, /api/ping）
"""

from __future__ import annotations

import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
LOCAL_KEYS_PATH = ROOT / "config" / "api_keys.local.json"
USER_AGENT = "ShanHaiTravelAtlas/1.0 (+http://127.0.0.1:8765)"

# Simple in-memory TTL cache: {cache_key: (expires_at, data)}
_CACHE: dict[str, tuple[float, Any]] = {}
CACHE_TTL_SECONDS = 600


def cache_get(key: str) -> Any | None:
    item = _CACHE.get(key)
    if not item:
        return None
    expires_at, data = item
    if time.time() > expires_at:
        _CACHE.pop(key, None)
        return None
    return data


def cache_set(key: str, data: Any, ttl: int = CACHE_TTL_SECONDS) -> None:
    _CACHE[key] = (time.time() + ttl, data)


def load_local_keys() -> dict[str, str]:
    keys: dict[str, str] = {}
    if LOCAL_KEYS_PATH.is_file():
        try:
            raw = json.loads(LOCAL_KEYS_PATH.read_text(encoding="utf-8"))
            if isinstance(raw, dict):
                for k, v in raw.items():
                    if isinstance(v, str) and v.strip():
                        keys[k] = v.strip()
        except Exception:
            pass

    env_map = {
        "amapKey": "AMAP_API_KEY",
        "googlePlacesKey": "GOOGLE_PLACES_API_KEY",
        "tripadvisorKey": "TRIPADVISOR_API_KEY",
        "unsplashKey": "UNSPLASH_ACCESS_KEY",
        "pexelsKey": "PEXELS_API_KEY",
    }
    for key_name, env_var in env_map.items():
        val = os.environ.get(env_var, "").strip()
        if val and not keys.get(key_name):
            keys[key_name] = val
    return keys


def http_json(
    url: str,
    *,
    method: str = "GET",
    headers: dict[str, str] | None = None,
    body: dict[str, Any] | None = None,
    timeout: int = 10,
) -> Any:
    req_headers = {"User-Agent": USER_AGENT, "Accept": "application/json"}
    if headers:
        req_headers.update(headers)
    data = None
    if body is not None:
        data = json.dumps(body).encode("utf-8")
        req_headers.setdefault("Content-Type", "application/json")
    req = urllib.request.Request(url, data=data, headers=req_headers, method=method)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read().decode("utf-8", errors="replace")
        return json.loads(raw)


def wmo_weather_label(code: int) -> tuple[str, str]:
    mapping = {
        0: ("晴朗", "☀️"),
        1: ("大部晴朗", "🌤️"),
        2: ("局部多云", "⛅"),
        3: ("阴天", "☁️"),
        45: ("有雾", "🌫️"),
        48: ("冻雾", "🌫️"),
        51: ("毛毛细雨", "🌦️"),
        53: ("小雨", "🌦️"),
        55: ("阵雨", "🌧️"),
        61: ("小雨", "🌧️"),
        63: ("中雨", "🌧️"),
        65: ("大雨", "⛈️"),
        71: ("小雪", "🌨️"),
        73: ("中雪", "❄️"),
        75: ("大雪", "❄️"),
        80: ("阵雨", "🌦️"),
        81: ("较强阵雨", "🌧️"),
        82: ("暴雨", "⛈️"),
        95: ("雷阵雨", "⛈️"),
    }
    return mapping.get(code, ("多云", "🌤️"))


def dressing_advice(temp: float, precip_prob: float) -> str:
    parts = []
    if temp >= 28:
        parts.append("天气炎热，建议透气体恤、防晒帽与墨镜")
    elif temp >= 21:
        parts.append("体感舒适偏暖，短袖或薄衬衫加一件轻薄防风外套即可")
    elif temp >= 14:
        parts.append("秋凉宜人，长袖配卫衣或风衣最适合暴走 Citywalk")
    elif temp >= 6:
        parts.append("早晚偏冷，建议针织衫叠穿大衣或轻羽绒")
    else:
        parts.append("寒冷模式，务必穿厚羽绒服、围巾与防风手套")

    if precip_prob >= 50:
        parts.append("降雨概率较高，建议随身带晴雨伞")
    elif precip_prob >= 25:
        parts.append("偶有阵雨可能，轻装可备折叠伞")
    return "；".join(parts) + "。"


def aqi_level_label(aqi: float) -> str:
    if aqi <= 50:
        return "优"
    if aqi <= 100:
        return "良"
    if aqi <= 150:
        return "轻度污染"
    if aqi <= 200:
        return "中度污染"
    return "重度污染"


def fetch_weather(lat: str, lng: str) -> dict[str, Any]:
    cache_key = f"weather:{lat}:{lng}"
    cached = cache_get(cache_key)
    if cached:
        return cached

    qs = urllib.parse.urlencode(
        {
            "latitude": lat,
            "longitude": lng,
            "current": "temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m",
            "daily": "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
            "forecast_days": 5,
            "timezone": "auto",
        }
    )
    data = http_json(f"https://api.open-meteo.com/v1/forecast?{qs}", timeout=8)
    air_quality = None
    try:
        aq_qs = urllib.parse.urlencode(
            {"latitude": lat, "longitude": lng, "current": "us_aqi,pm2_5,uv_index", "timezone": "auto"}
        )
        aq = http_json(f"https://air-quality-api.open-meteo.com/v1/air-quality?{aq_qs}", timeout=6).get("current", {})
        if aq.get("us_aqi") is not None:
            aqi_num = float(aq["us_aqi"])
            air_quality = {
                "aqi": round(aqi_num),
                "level": aqi_level_label(aqi_num),
                "pm25": round(float(aq["pm2_5"]), 1) if aq.get("pm2_5") is not None else None,
                "uv": round(float(aq["uv_index"]), 1) if aq.get("uv_index") is not None else None,
            }
    except Exception:
        pass
    cur = data.get("current", {})
    daily = data.get("daily", {})
    code = int(cur.get("weather_code", 2))
    label, icon = wmo_weather_label(code)

    days = []
    times = daily.get("time", [])
    for idx, dstr in enumerate(times):
        dcode = int((daily.get("weather_code") or [2])[idx])
        dlabel, dicon = wmo_weather_label(dcode)
        days.append(
            {
                "date": dstr,
                "label": dlabel,
                "icon": dicon,
                "tMax": round(float((daily.get("temperature_2m_max") or [0])[idx])),
                "tMin": round(float((daily.get("temperature_2m_min") or [0])[idx])),
                "precipProb": int((daily.get("precipitation_probability_max") or [0])[idx] or 0),
            }
        )

    today_precip = days[0]["precipProb"] if days else 0
    temp_val = float(cur.get("temperature_2m", 20))
    result = {
        "ok": True,
        "provider": "Open-Meteo + AQI",
        "current": {
            "temp": round(temp_val, 1),
            "feelsLike": round(float(cur.get("apparent_temperature", temp_val)), 1),
            "humidity": cur.get("relative_humidity_2m"),
            "windKmh": cur.get("wind_speed_10m"),
            "label": label,
            "icon": icon,
            "time": cur.get("time", ""),
        },
        "airQuality": air_quality,
        "advice": dressing_advice(temp_val, today_precip),
        "daily": days,
    }
    cache_set(cache_key, result, ttl=900)
    return result


def fetch_fx(base: str, target: str) -> dict[str, Any]:
    base = base.upper()
    target = target.upper()
    cache_key = f"fx:{base}:{target}"
    cached = cache_get(cache_key)
    if cached:
        return cached

    # Primary: open.er-api.com (supports HKD, MOP, CNY with zero key!)
    try:
        data = http_json(f"https://open.er-api.com/v6/latest/{urllib.parse.quote(base)}", timeout=8)
        rate = data.get("rates", {}).get(target)
        if rate:
            result = {
                "ok": True,
                "base": base,
                "target": target,
                "rate": round(float(rate), 4),
                "inverseRate": round(1.0 / float(rate), 4),
                "updatedAt": data.get("time_last_update_utc", ""),
                "provider": "ExchangeRate-API (免 Key)",
            }
            cache_set(cache_key, result, ttl=1800)
            return result
    except Exception:
        pass

    # Secondary fallback: Frankfurter (supports HKD <-> CNY; MOP tracks HKD ~1.03)
    fb_base = "HKD" if base == "MOP" else base
    data = http_json(
        f"https://api.frankfurter.app/latest?from={urllib.parse.quote(fb_base)}&to={urllib.parse.quote(target)}",
        timeout=8,
    )
    raw_rate = float(data["rates"][target])
    rate = raw_rate / 1.03 if base == "MOP" else raw_rate
    result = {
        "ok": True,
        "base": base,
        "target": target,
        "rate": round(rate, 4),
        "inverseRate": round(1.0 / rate, 4),
        "updatedAt": data.get("date", ""),
        "provider": "Frankfurter ECB (免 Key)",
    }
    cache_set(cache_key, result, ttl=1800)
    return result


def fetch_amap_poi(keyword: str, city: str, api_key: str) -> dict[str, Any]:
    if not api_key:
        return {"ok": False, "error": "missing_key", "message": "未配置高德地图 API Key"}
    cache_key = f"amap:{city}:{keyword}"
    cached = cache_get(cache_key)
    if cached:
        return cached

    qs = urllib.parse.urlencode(
        {
            "key": api_key,
            "keywords": keyword,
            "city": city,
            "extensions": "all",
            "offset": 1,
            "page": 1,
        }
    )
    data = http_json(f"https://restapi.amap.com/v3/place/text?{qs}", timeout=8)
    if data.get("status") != "1":
        return {"ok": False, "error": "api_error", "message": data.get("info", "高德接口返回异常")}
    pois = data.get("pois") or []
    if not pois:
        return {"ok": True, "poi": None}
    poi = pois[0]
    biz = poi.get("biz_ext") or {}
    photos = [p.get("url") for p in (poi.get("photos") or []) if isinstance(p, dict) and p.get("url")][:3]
    result = {
        "ok": True,
        "provider": "高德地图 POI",
        "poi": {
            "name": poi.get("name", ""),
            "address": poi.get("address") if isinstance(poi.get("address"), str) else "",
            "rating": biz.get("rating") if isinstance(biz.get("rating"), str) else "",
            "cost": biz.get("cost") if isinstance(biz.get("cost"), str) else "",
            "openTime": biz.get("open_time") if isinstance(biz.get("open_time"), str) else "",
            "tel": poi.get("tel") if isinstance(poi.get("tel"), str) else "",
            "location": poi.get("location", ""),
            "photos": photos,
        },
    }
    cache_set(cache_key, result, ttl=1200)
    return result


def fetch_google_reviews(query: str, api_key: str, lang: str = "zh-CN") -> dict[str, Any]:
    if not api_key:
        return {"ok": False, "error": "missing_key", "message": "未配置 Google Places API Key"}
    cache_key = f"google:{lang}:{query}"
    cached = cache_get(cache_key)
    if cached:
        return cached

    url = "https://places.googleapis.com/v1/places:searchText"
    headers = {
        "X-Goog-Api-Key": api_key,
        "X-Goog-FieldMask": (
            "places.displayName,places.rating,places.userRatingCount,"
            "places.formattedAddress,places.googleMapsUri,places.reviews,places.photos"
        ),
    }
    data = http_json(
        url,
        method="POST",
        headers=headers,
        body={"textQuery": query, "languageCode": lang, "maxResultCount": 1},
        timeout=10,
    )
    places = data.get("places") or []
    if not places:
        return {"ok": True, "place": None, "reviews": [], "photos": []}

    place = places[0]
    place_name = (place.get("displayName") or {}).get("text") or query
    reviews = []
    for r in (place.get("reviews") or [])[:4]:
        text_obj = r.get("text") or r.get("originalText") or {}
        text = text_obj.get("text", "").strip()
        if not text:
            continue
        reviews.append(
            {
                "platform": "Google Maps 实时",
                "author": (r.get("authorAttribution") or {}).get("displayName", "Google 游客"),
                "rating": r.get("rating", place.get("rating", 4.5)),
                "date": r.get("relativePublishTimeDescription", "近期评价"),
                "topic": "实时原声点评",
                "target": place_name,
                "quote": text,
                "sourceLabel": f"Google Places API 实时拉取（总评分 {place.get('rating', '-')}/5 · {place.get('userRatingCount', '')} 条评价）",
                "sourceUrl": place.get("googleMapsUri", ""),
                "isLive": True,
            }
        )

    photos = []
    for p in (place.get("photos") or [])[:3]:
        pname = p.get("name", "")
        if pname:
            author_name = ((p.get("authorAttributions") or [{}])[0]).get("displayName", "Google Contributor")
            photos.append(
                {
                    "label": place_name,
                    "url": f"/api/google/photo?name={urllib.parse.quote(pname)}",
                    "fullUrl": f"/api/google/photo?name={urllib.parse.quote(pname)}&maxWidth=1400",
                    "credit": f"Google Maps · {author_name}",
                    "sourceUrl": place.get("googleMapsUri", ""),
                    "provider": "Google Places",
                }
            )

    result = {
        "ok": True,
        "provider": "Google Places API",
        "place": {
            "name": place_name,
            "rating": place.get("rating"),
            "userRatingCount": place.get("userRatingCount"),
            "address": place.get("formattedAddress", ""),
            "url": place.get("googleMapsUri", ""),
        },
        "reviews": reviews,
        "photos": photos,
    }
    cache_set(cache_key, result, ttl=1200)
    return result


def fetch_tripadvisor_reviews(query: str, api_key: str) -> dict[str, Any]:
    if not api_key:
        return {"ok": False, "error": "missing_key", "message": "未配置 TripAdvisor API Key"}
    cache_key = f"ta:{query}"
    cached = cache_get(cache_key)
    if cached:
        return cached

    qs = urllib.parse.urlencode({"key": api_key, "searchQuery": query, "language": "zh_CN"})
    search_data = http_json(f"https://api.content.tripadvisor.com/api/v1/location/search?{qs}", timeout=10)
    locs = search_data.get("data") or []
    if not locs:
        return {"ok": True, "reviews": [], "photos": []}

    loc = locs[0]
    loc_id = loc.get("location_id")
    loc_name = loc.get("name", query)
    rev_qs = urllib.parse.urlencode({"key": api_key, "language": "zh_CN", "limit": 3})
    rev_data = http_json(f"https://api.content.tripadvisor.com/api/v1/location/{loc_id}/reviews?{rev_qs}", timeout=10)

    reviews = []
    for r in rev_data.get("data") or []:
        quote = (r.get("text") or "").strip()
        if not quote:
            continue
        reviews.append(
            {
                "platform": "TripAdvisor 实时",
                "author": (r.get("user") or {}).get("username", "TripAdvisor 旅客"),
                "rating": r.get("rating", 4.5),
                "date": (r.get("published_date") or "")[:10] or "近期评价",
                "topic": r.get("title") or "全球旅客实评",
                "target": loc_name,
                "quote": quote,
                "sourceLabel": "TripAdvisor Content API 实时拉取",
                "sourceUrl": r.get("url", ""),
                "isLive": True,
            }
        )

    photos = []
    try:
        ph_qs = urllib.parse.urlencode({"key": api_key, "language": "zh_CN", "limit": 3})
        ph_data = http_json(f"https://api.content.tripadvisor.com/api/v1/location/{loc_id}/photos?{ph_qs}", timeout=8)
        for p in ph_data.get("data") or []:
            img_url = ((p.get("images") or {}).get("large") or {}).get("url") or (
                ((p.get("images") or {}).get("original") or {}).get("url")
            )
            if img_url:
                photos.append(
                    {
                        "label": p.get("caption") or loc_name,
                        "url": img_url,
                        "fullUrl": img_url,
                        "credit": f"TripAdvisor · {(p.get('user') or {}).get('username', 'Traveler')}",
                        "sourceUrl": "",
                        "provider": "TripAdvisor",
                    }
                )
    except Exception:
        pass

    result = {"ok": True, "provider": "TripAdvisor API", "reviews": reviews, "photos": photos}
    cache_set(cache_key, result, ttl=1200)
    return result


class TravelProxyHandler(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".webmanifest": "application/manifest+json; charset=utf-8",
        ".js": "application/javascript; charset=utf-8",
    }

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def _send_json(self, payload: Any, status: int = 200) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _resolve_key(self, header_name: str, config_name: str) -> str:
        from_header = (self.headers.get(header_name) or "").strip()
        if from_header:
            return from_header
        return load_local_keys().get(config_name, "")

    def do_POST(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/api/save-local-keys":
            try:
                length = int(self.headers.get("Content-Length", "0"))
                raw = self.rfile.read(min(length, 16384)).decode("utf-8")
                incoming = json.loads(raw) if raw else {}
                allowed = ("amapKey", "googlePlacesKey", "tripadvisorKey", "unsplashKey", "pexelsKey")
                existing = load_local_keys()
                for field in allowed:
                    if field in incoming:
                        val = str(incoming[field] or "").strip()
                        if val:
                            existing[field] = val
                        else:
                            existing.pop(field, None)
                LOCAL_KEYS_PATH.parent.mkdir(parents=True, exist_ok=True)
                LOCAL_KEYS_PATH.write_text(json.dumps(existing, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
                try:
                    os.chmod(LOCAL_KEYS_PATH, 0o600)
                except OSError:
                    pass
                self._send_json({"ok": True, "savedPath": "config/api_keys.local.json"})
            except Exception as exc:
                self._send_json({"ok": False, "message": str(exc)}, status=400)
            return
        self._send_json({"ok": False, "message": "Not found"}, status=404)

    def do_GET(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        qs = urllib.parse.parse_qs(parsed.query)

        # Protect local secrets from static serving
        if "api_keys.local.json" in path or "/." in path:
            self.send_error(HTTPStatus.FORBIDDEN, "Forbidden")
            return

        if not path.startswith("/api/"):
            super().do_GET()
            return

        try:
            if path == "/api/status":
                lk = load_local_keys()
                self._send_json(
                    {
                        "ok": True,
                        "mode": "local-proxy",
                        "server": "scripts/server.py",
                        "endpoints": [
                            "/api/status",
                            "/api/guides",
                            "/api/guides/{cityId}",
                            "/api/foods",
                            "/api/landmarks",
                            "/api/weather?lat=22.3193&lng=114.1694",
                            "/api/fx?base=HKD&target=CNY",
                            "/api/ping?provider=open-meteo",
                        ],
                        "configuredOnServer": {
                            "amapKey": bool(lk.get("amapKey")),
                            "googlePlacesKey": bool(lk.get("googlePlacesKey")),
                            "tripadvisorKey": bool(lk.get("tripadvisorKey")),
                            "unsplashKey": bool(lk.get("unsplashKey")),
                            "pexelsKey": bool(lk.get("pexelsKey")),
                        },
                    }
                )
                return

            if path == "/api/guides":
                mf = json.loads((ROOT / "data" / "manifest.json").read_text(encoding="utf-8"))
                self._send_json({"ok": True, **mf})
                return

            if path.startswith("/api/guides/"):
                city_id = "".join(ch for ch in path[len("/api/guides/"):] if ch.isalnum() or ch == "-")
                gpath = ROOT / "data" / "guides" / f"{city_id}.json"
                if not gpath.is_file():
                    self._send_json({"ok": False, "message": f"Guide not found: {city_id}"}, status=404)
                    return
                self._send_json({"ok": True, "guide": json.loads(gpath.read_text(encoding="utf-8"))})
                return

            if path == "/api/foods":
                payload = json.loads((ROOT / "data" / "foods.json").read_text(encoding="utf-8"))
                city_filter = qs.get("city", [""])[0].strip().lower()
                items = payload.get("items", [])
                if city_filter:
                    items = [x for x in items if x.get("cityId") == city_filter or x.get("cityName") == city_filter]
                self._send_json({"ok": True, "count": len(items), "builtAt": payload.get("builtAt"), "items": items})
                return

            if path == "/api/landmarks":
                payload = json.loads((ROOT / "data" / "landmarks.json").read_text(encoding="utf-8"))
                city_filter = qs.get("city", [""])[0].strip().lower()
                items = payload.get("items", [])
                if city_filter:
                    items = [x for x in items if x.get("cityId") == city_filter or x.get("cityName") == city_filter]
                self._send_json({"ok": True, "count": len(items), "builtAt": payload.get("builtAt"), "items": items})
                return

            if path == "/api/weather":
                lat = qs.get("lat", [""])[0]
                lng = qs.get("lng", [""])[0]
                if not lat or not lng:
                    self._send_json({"ok": False, "message": "Missing lat/lng"}, status=400)
                    return
                self._send_json(fetch_weather(lat, lng))
                return

            if path == "/api/fx":
                base = qs.get("base", ["HKD"])[0]
                target = qs.get("target", ["CNY"])[0]
                self._send_json(fetch_fx(base, target))
                return

            if path == "/api/amap/poi":
                keyword = qs.get("keyword", [""])[0]
                city = qs.get("city", [""])[0]
                key = self._resolve_key("X-Amap-Key", "amapKey")
                self._send_json(fetch_amap_poi(keyword, city, key))
                return

            if path == "/api/google/reviews":
                query = qs.get("query", [""])[0]
                lang = qs.get("lang", ["zh-CN"])[0]
                key = self._resolve_key("X-Google-Places-Key", "googlePlacesKey")
                self._send_json(fetch_google_reviews(query, key, lang))
                return

            if path == "/api/google/photo":
                photo_name = qs.get("name", [""])[0]
                max_w = qs.get("maxWidth", ["960"])[0]
                key = self._resolve_key("X-Google-Places-Key", "googlePlacesKey")
                if not key or not photo_name.startswith("places/"):
                    self.send_error(HTTPStatus.BAD_REQUEST, "Invalid photo request")
                    return
                photo_url = f"https://places.googleapis.com/v1/{photo_name}/media?maxWidthPx={urllib.parse.quote(max_w)}&key={urllib.parse.quote(key)}"
                req = urllib.request.Request(photo_url, headers={"User-Agent": USER_AGENT})
                with urllib.request.urlopen(req, timeout=10) as resp:
                    img_bytes = resp.read()
                    ctype = resp.headers.get("Content-Type", "image/jpeg")
                self.send_response(200)
                self.send_header("Content-Type", ctype)
                self.send_header("Content-Length", str(len(img_bytes)))
                self.end_headers()
                self.wfile.write(img_bytes)
                return

            if path == "/api/tripadvisor/reviews":
                query = qs.get("query", [""])[0]
                key = self._resolve_key("X-Tripadvisor-Key", "tripadvisorKey")
                self._send_json(fetch_tripadvisor_reviews(query, key))
                return

            if path == "/api/unsplash":
                query = qs.get("query", [""])[0]
                count = qs.get("count", ["4"])[0]
                key = self._resolve_key("X-Unsplash-Key", "unsplashKey")
                if not key:
                    self._send_json({"ok": False, "error": "missing_key", "photos": []})
                    return
                u = f"https://api.unsplash.com/search/photos?query={urllib.parse.quote(query)}&per_page={urllib.parse.quote(count)}&orientation=landscape"
                data = http_json(u, headers={"Authorization": f"Client-ID {key}"}, timeout=8)
                photos = [
                    {
                        "label": item.get("alt_description") or query,
                        "url": (item.get("urls") or {}).get("regular", ""),
                        "fullUrl": (item.get("urls") or {}).get("full", ""),
                        "credit": f"Photo by {(item.get('user') or {}).get('name', 'Unsplash')}",
                        "sourceUrl": (item.get("links") or {}).get("html", "https://unsplash.com"),
                        "provider": "Unsplash",
                    }
                    for item in (data.get("results") or [])
                ]
                self._send_json({"ok": True, "photos": photos})
                return

            if path == "/api/pexels":
                query = qs.get("query", [""])[0]
                count = qs.get("count", ["4"])[0]
                key = self._resolve_key("X-Pexels-Key", "pexelsKey")
                if not key:
                    self._send_json({"ok": False, "error": "missing_key", "photos": []})
                    return
                u = f"https://api.pexels.com/v1/search?query={urllib.parse.quote(query)}&per_page={urllib.parse.quote(count)}&orientation=landscape"
                data = http_json(u, headers={"Authorization": key}, timeout=8)
                photos = [
                    {
                        "label": item.get("alt") or query,
                        "url": (item.get("src") or {}).get("large", ""),
                        "fullUrl": (item.get("src") or {}).get("original", ""),
                        "credit": f"Photo by {item.get('photographer', 'Pexels')}",
                        "sourceUrl": item.get("url", "https://www.pexels.com"),
                        "provider": "Pexels",
                    }
                    for item in (data.get("photos") or [])
                ]
                self._send_json({"ok": True, "photos": photos})
                return

            if path == "/api/ping":
                provider = qs.get("provider", [""])[0]
                t0 = time.time()
                if provider == "open-meteo":
                    res = fetch_weather("22.3193", "114.1694")
                    ok, msg = bool(res.get("ok")), f"香港实时 {res['current']['temp']}°C {res['current']['label']}"
                elif provider == "fx":
                    res = fetch_fx("HKD", "CNY")
                    ok, msg = bool(res.get("ok")), f"1 HKD ≈ ¥{res['rate']} CNY"
                elif provider == "wiki":
                    d = http_json("https://zh.wikipedia.org/api/rest_v1/page/summary/%E9%A6%99%E6%B8%AF", timeout=8)
                    ok, msg = bool(d.get("extract")), "中文维基百科连通正常"
                elif provider == "amap":
                    key = self._resolve_key("X-Amap-Key", "amapKey")
                    res = fetch_amap_poi("大馆", "香港", key)
                    ok = bool(res.get("ok") and res.get("poi"))
                    msg = f"命中 POI：{res['poi']['name']}" if ok else res.get("message", "未配置 Key 或无结果")
                elif provider == "google":
                    key = self._resolve_key("X-Google-Places-Key", "googlePlacesKey")
                    res = fetch_google_reviews("Tai Kwun Hong Kong", key)
                    ok = bool(res.get("ok") and res.get("place"))
                    msg = f"命中地点：{res['place']['name']}（{len(res.get('reviews', []))} 条实评）" if ok else res.get("message", "未配置 Key")
                elif provider == "tripadvisor":
                    key = self._resolve_key("X-Tripadvisor-Key", "tripadvisorKey")
                    res = fetch_tripadvisor_reviews("Victoria Peak Hong Kong", key)
                    ok = bool(res.get("ok") and (res.get("reviews") or res.get("photos")))
                    msg = f"拉取到 {len(res.get('reviews', []))} 条猫途鹰实评" if ok else res.get("message", "未配置 Key")
                elif provider == "unsplash":
                    key = self._resolve_key("X-Unsplash-Key", "unsplashKey")
                    if not key:
                        ok, msg = False, "未配置 Unsplash Access Key"
                    else:
                        d = http_json("https://api.unsplash.com/search/photos?query=Hong+Kong&per_page=1", headers={"Authorization": f"Client-ID {key}"}, timeout=8)
                        ok, msg = bool(d.get("results")), "Unsplash 图库连通正常"
                elif provider == "pexels":
                    key = self._resolve_key("X-Pexels-Key", "pexelsKey")
                    if not key:
                        ok, msg = False, "未配置 Pexels API Key"
                    else:
                        d = http_json("https://api.pexels.com/v1/search?query=Hong+Kong&per_page=1", headers={"Authorization": key}, timeout=8)
                        ok, msg = bool(d.get("photos")), "Pexels 图库连通正常"
                else:
                    ok, msg = False, f"未知数据源: {provider}"

                self._send_json(
                    {
                        "ok": ok,
                        "provider": provider,
                        "latencyMs": int((time.time() - t0) * 1000),
                        "message": msg,
                    }
                )
                return

            self._send_json({"ok": False, "message": "Unknown API endpoint"}, status=404)
        except urllib.error.HTTPError as err:
            self._send_json(
                {"ok": False, "error": f"http_{err.code}", "message": f"上游接口返回 HTTP {err.code}"},
                status=200,
            )
        except Exception as exc:
            self._send_json(
                {"ok": False, "error": "upstream_error", "message": f"请求失败：{exc}"},
                status=200,
            )


def main() -> int:
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    server = ThreadingHTTPServer(("127.0.0.1", port), TravelProxyHandler)
    print(f"山海行纪本地服务与 API 代理已启动: http://127.0.0.1:{port}")
    print("免 Key 实时接口：天气 (Open-Meteo) · 汇率 (HKD/MOP/CNY) · Wikipedia/Wikimedia")
    print("可选 Key 代理：高德地图 POI · Google Places 真实评论 · TripAdvisor · Unsplash · Pexels")
    print("按 Ctrl+C 停止服务")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n服务已停止。")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
