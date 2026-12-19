#!/usr/bin/env python3
"""
瑜游记 (yuyouji.app) · 真实高清实景摄影抓取与本地极速压缩工具

用途：
1. 从 Wikimedia Commons (CC / Public Domain) 检索真实实景照片（自动过滤地图/SVG/Logo/竖图/低清图）。
2. 自动下载到本地并通过 macOS `sips` 压缩至 Web 最优尺寸（默认长边 1200px、JPEG 质量 78%，单张约 70–160KB）。
3. 供日常内容更新与 5 小时自动化任务直接调用：
   python3 scripts/fetch_real_photos.py --query "Victoria Harbour Hong Kong sunset" --out assets/images/real/hk-hero.jpg
"""

import argparse
import json
import pathlib
import re
import subprocess
import sys
import urllib.parse
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
USER_AGENT = "YuYouJiTravelAtlas/2.0 (https://yuyouji.app; contact@yuyouji.app) Python/urllib"

BAD_TITLE_RE = re.compile(
    r"(\.svg|\.png|\.gif|\.pdf|\.djvu|\.tif|\.ogg|\.webm|map|locator|flag|logo|icon|emblem|seal|coat_of_arms|"
    r"diagram|chart|plan|floorplan|route|metro|mtr|sign|plaque|poster|ticket|stamp|coin|banknote|book|page|scan|"
    r"portrait|grave|tombstone|construction|destroyed|damaged|model|miniature|cartoon|drawing|painting|sketch)",
    re.IGNORECASE,
)


def http_get_json(url: str, timeout: int = 20):
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def download_file(url: str, dest: pathlib.Path, timeout: int = 30) -> bool:
    dest.parent.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        data = resp.read()
        if len(data) < 8000:
            return False
        dest.write_bytes(data)
    return True


def optimize_jpeg(path: pathlib.Path, max_dim: int = 1200, quality: int = 76, target_bytes: int = 200 * 1024):
    """Resize and compress image using macOS native `sips` with two-pass cap (<= 200 KB target)."""
    def run_pass(dim: int, qual: int) -> bool:
        tmp = path.with_suffix(".opt.jpg")
        cmd = [
            "sips",
            "-Z", str(dim),
            "-s", "format", "jpeg",
            "-s", "formatOptions", str(qual),
            str(path),
            "--out", str(tmp),
        ]
        res = subprocess.run(cmd, capture_output=True, text=True)
        if res.returncode == 0 and tmp.exists() and tmp.stat().st_size > 8000:
            tmp.replace(path)
            return True
        if tmp.exists():
            tmp.unlink()
        return False

    ok = run_pass(max_dim, quality)
    if ok and path.stat().st_size > target_bytes:
        run_pass(min(max_dim, 1080), min(quality, 66))
    return ok


def strip_html(s: str) -> str:
    return re.sub(r"<[^>]+>", "", s or "").strip()


def search_commons_photo(queries, exclude_urls=None, min_width=700):
    """Search Wikimedia Commons across fallback queries and pick the best landscape real photograph."""
    exclude_urls = exclude_urls or set()
    if isinstance(queries, str):
        queries = [queries]

    for query in queries:
        params = urllib.parse.urlencode(
            {
                "action": "query",
                "format": "json",
                "generator": "search",
                "gsrnamespace": "6",  # File:
                "gsrsearch": f"{query} filetype:bitmap",
                "gsrlimit": "15",
                "prop": "imageinfo",
                "iiprop": "url|size|mime|extmetadata",
                "iiurlwidth": "1280",
            }
        )
        url = f"https://commons.wikimedia.org/w/api.php?{params}"
        try:
            data = http_get_json(url)
        except Exception as exc:
            print(f"  [warn] commons search failed for {query!r}: {exc}", file=sys.stderr)
            continue

        pages = list((data.get("query") or {}).get("pages", {}).values())
        # Preserve relevance order by index
        pages.sort(key=lambda p: p.get("index", 999))

        candidates = []
        for p in pages:
            title = p.get("title", "")
            if BAD_TITLE_RE.search(title):
                continue
            infos = p.get("imageinfo") or []
            if not infos:
                continue
            ii = infos[0]
            mime = (ii.get("mime") or "").lower()
            if mime not in ("image/jpeg", "image/webp"):
                continue
            w = int(ii.get("width") or 0)
            h = int(ii.get("height") or 0)
            if w < min_width or h < 450:
                continue
            ratio = w / max(h, 1)
            # Prefer clean landscape photography (4:3 to 2.2:1)
            if ratio < 1.05 or ratio > 2.45:
                continue
            thumb = ii.get("thumburl") or ii.get("url")
            orig = ii.get("url")
            if not thumb or orig in exclude_urls:
                continue

            meta = ii.get("extmetadata") or {}
            artist = strip_html((meta.get("Artist") or {}).get("value", ""))[:60]
            lic = strip_html((meta.get("LicenseShortName") or {}).get("value", "Wikimedia Commons"))[:40]
            # Score: favor high resolution, 3:2/16:10 ratio, and top search rank
            score = 100 - int(p.get("index", 10)) * 5
            if 1.25 <= ratio <= 1.78:
                score += 18
            if w >= 1600:
                score += 10
            candidates.append(
                {
                    "score": score,
                    "title": title,
                    "thumburl": thumb,
                    "origurl": orig,
                    "width": w,
                    "height": h,
                    "artist": artist or "Wikimedia Commons",
                    "license": lic,
                    "sourceUrl": ii.get("descriptionurl") or f"https://commons.wikimedia.org/wiki/{urllib.parse.quote(title)}",
                }
            )

        if candidates:
            candidates.sort(key=lambda c: c["score"], reverse=True)
            return candidates[0]

    return None


def fetch_and_save(queries, out_path: pathlib.Path, exclude_urls=None, max_dim: int = 1200, quality: int = 78):
    best = search_commons_photo(queries, exclude_urls=exclude_urls)
    if not best:
        return None
    ok = False
    for candidate_url in (best["thumburl"], best["origurl"]):
        try:
            if download_file(candidate_url, out_path):
                ok = True
                break
        except Exception:
            continue
    if not ok:
        return None
    optimize_jpeg(out_path, max_dim=max_dim, quality=quality)
    best["localPath"] = str(out_path.relative_to(ROOT)).replace("\\", "/")
    best["sizeKB"] = round(out_path.stat().st_size / 1024, 1)
    return best


def main():
    parser = argparse.ArgumentParser(description="Fetch real Wikimedia Commons photo and compress locally.")
    parser.add_argument("--query", "-q", action="append", required=True, help="Search query (can repeat for fallbacks)")
    parser.add_argument("--out", "-o", required=True, help="Output relative or absolute JPEG path")
    parser.add_argument("--max-dim", type=int, default=1200)
    parser.add_argument("--quality", type=int, default=78)
    args = parser.parse_args()

    out_path = pathlib.Path(args.out)
    if not out_path.is_absolute():
        out_path = ROOT / out_path

    res = fetch_and_save(args.query, out_path, max_dim=args.max_dim, quality=args.quality)
    if not res:
        print("ERROR: No suitable real photograph found.", file=sys.stderr)
        sys.exit(1)
    print(json.dumps(res, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
