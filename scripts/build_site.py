#!/usr/bin/env python3
"""
山海行纪 · 中国大陆与港澳旅游攻略合集 构建脚本
- 校验 data/roadmap.json、data/changelog.json 与 data/guides/*.json
- 生成前端可直接加载（兼容 file:// 与 http://）的 data/bundle.js 与 data/manifest.json
- 自动导出永久保存的 Markdown 合集至 collection/SUMMARY.md 与 collection/<slug>.md
"""

from __future__ import annotations

import datetime
import html
import json
import re
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
GUIDES_DIR = DATA_DIR / "guides"
COLLECTION_DIR = ROOT / "collection"
SITE_ORIGIN = "https://yuyouji.app"


def load_json(path: Path) -> Any:
    with path.open("r", encoding="utf-8") as f:
        return json.load(f)


def write_text(path: Path, content: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as f:
        f.write(content)


def short_lead(text: str, max_len: int = 24) -> str:
    s = str(text or "").strip()
    if not s:
        return ""
    for sep in ("（", "(", "：", ":", "；"):
        if sep in s:
            head = s.split(sep, 1)[0].strip()
            if 2 <= len(head) <= max_len:
                return head
    return s[:max_len].strip()


def render_guide_markdown(guide: dict[str, Any]) -> str:
    lines: list[str] = []
    status_map = {
        "completed": "已完成",
        "in-progress": f"连载更新中（第 {guide.get('currentStage', 1)}/{guide.get('totalStages', 3)} 天）",
        "planned": "待解锁",
    }
    status_label = status_map.get(guide.get("status", ""), guide.get("status", ""))

    lines.append(f"# {guide['name']} · {guide.get('subtitle', '')}")
    lines.append("")
    lines.append(
        f"> **地区**：{guide.get('region', '')} · {guide.get('province', '')}  |  "
        f"**状态**：{status_label}  |  **最近更新**：{guide.get('lastUpdated', '未记录')}"
    )
    lines.append("")

    hero = guide.get("hero", {})
    if hero.get("quote"):
        lines.append(f"*{hero['quote']}*")
        lines.append("")

    qf = guide.get("quickFacts", {})
    if qf:
        lines.append("## 行前速览")
        lines.append("")
        labels = [
            ("bestSeason", "最佳季节"),
            ("recommendedDays", "建议天数"),
            ("budgetPerDay", "参考日均预算"),
            ("language", "语言沟通"),
            ("currency", "支付与货币"),
            ("transportTip", "交通亮点"),
        ]
        for key, label in labels:
            if qf.get(key):
                lines.append(f"- **{label}**：{qf[key]}")
        lines.append("")

    if guide.get("overview"):
        lines.append("## 城市印象")
        lines.append("")
        lines.append(guide["overview"])
        lines.append("")

    hc = guide.get("historyAndCulture", {})
    if hc:
        lines.append("## 一、人文与历史")
        lines.append("")
        if hc.get("summary"):
            lines.append(hc["summary"])
            lines.append("")
        if hc.get("timeline"):
            lines.append("### 历史脉络")
            lines.append("")
            for item in hc["timeline"]:
                lines.append(f"- **{item['period']} · {item['title']}**：{item['detail']}")
            lines.append("")
        if hc.get("culturalThemes"):
            lines.append("### 文化符号与城市密码")
            lines.append("")
            for theme in hc["culturalThemes"]:
                lines.append(f"#### {theme['title']}")
                lines.append(theme["description"])
                if theme.get("whereToFeel"):
                    lines.append(f"- **沉浸体验地**：{theme['whereToFeel']}")
                lines.append("")
        if hc.get("neighborhoods"):
            lines.append("### 必懂片区格局")
            lines.append("")
            for nb in hc["neighborhoods"]:
                lines.append(f"- **{nb['name']}**（{nb.get('vibe', '')}）：{nb.get('highlights', '')}")
            lines.append("")

    lm = guide.get("landmarks", {})
    if lm.get("items"):
        lines.append("## 二、核心打卡点与机位")
        lines.append("")
        if lm.get("stageNote"):
            lines.append(f"> {lm['stageNote']}")
            lines.append("")
        for spot in lm["items"]:
            lines.append(f"### {spot['name']}（{spot.get('district', '')} · {spot.get('category', '')}）")
            lines.append(
                f"- **建议时长**：{spot.get('recommendedDuration', '1-2小时')}  |  "
                f"**门票**：{spot.get('ticketInfo', '详见现场')}  |  "
                f"**最佳时段**：{spot.get('bestTime', '全天皆宜')}"
            )
            if spot.get("description"):
                lines.append(f"- **亮点**：{spot['description']}")
            if spot.get("photoSpot"):
                lines.append(f"- **出片机位**：{spot['photoSpot']}")
            lines.append("")

    foods = guide.get("foods", {})
    if foods.get("items"):
        lines.append("## 三、地道美食地图")
        lines.append("")
        if foods.get("stageNote"):
            lines.append(f"> {foods['stageNote']}")
            lines.append("")
        for food in foods["items"]:
            must_order = "、".join(food.get("mustOrder", []))
            lines.append(f"### {food['name']}（{food.get('type', '')} · {food.get('district', '')}）")
            lines.append(f"- **人均参考**：{food.get('avgPrice', '视点单而定')}  |  **招牌必点**：{must_order}")
            if food.get("description"):
                lines.append(f"- **风味特色**：{food['description']}")
            if food.get("localVerdict"):
                lines.append(f"- **真实口碑**：{food['localVerdict']}")
            if food.get("tip"):
                lines.append(f"- **实用贴士**：{food['tip']}")
            lines.append("")

    itin = guide.get("itineraries", {})
    if itin.get("routes"):
        lines.append("## 四、推荐漫游路线")
        lines.append("")
        if itin.get("stageNote"):
            lines.append(f"> {itin['stageNote']}")
            lines.append("")
        for route in itin["routes"]:
            lines.append(f"### {route['title']}（{route.get('pace', '')}）")
            for stop in route.get("stops", []):
                lines.append(f"- **{stop.get('time', '')} {stop['place']}**：{stop['detail']}")
            lines.append("")

    tips = guide.get("practicalTips", [])
    if tips:
        lines.append("## 五、行前与避坑贴士")
        lines.append("")
        for tip in tips:
            lines.append(f"- **[{tip.get('category', '贴士')}] {tip['title']}**：{tip['detail']}")
        lines.append("")

    reviews = guide.get("reviews", {})
    if reviews.get("items"):
        lines.append("## 六、多平台真实游客评价与口碑汇总")
        lines.append("")
        if reviews.get("stageNote"):
            lines.append(f"> {reviews['stageNote']}")
            lines.append("")
        for rev in reviews["items"]:
            lines.append(
                f"### [{rev.get('platform', '平台')}] {rev.get('target', '')}（评分参考 {rev.get('rating', '-')} / 5）"
            )
            lines.append(f"> {rev.get('quote', '')}")
            if rev.get("pros"):
                lines.append(f"- **好评亮点**：{'；'.join(rev['pros'])}")
            if rev.get("cons"):
                lines.append(f"- **槽点与避坑**：{'；'.join(rev['cons'])}")
            lines.append(
                f"- *来源归属：{rev.get('sourceLabel', rev.get('platform', ''))} · {rev.get('date', '')}*"
            )
            lines.append("")

    return "\n".join(lines).strip() + "\n"


def audit_guide_quality(guide: dict[str, Any]) -> list[str]:
    """Check strict editorial quality bar so 5-hour cadence never degrades content depth."""
    warnings: list[str] = []
    gid = guide.get("id", "unknown")
    stage = int(guide.get("currentStage", 1))
    mode = guide.get("mode", "multi-day")
    hc = guide.get("historyAndCulture", {})
    lm_count = len(guide.get("landmarks", {}).get("items", []))
    fd_count = len(guide.get("foods", {}).get("items", []))
    rt_count = len(guide.get("itineraries", {}).get("routes", []))
    tp_count = len(guide.get("practicalTips", []))
    rv_count = len(guide.get("reviews", {}).get("items", []))
    wk_count = len(guide.get("wikiQueries", {}).get("commonsQueries", []))

    if not guide.get("geo", {}).get("lat"):
        warnings.append(f"{gid}: missing geo coordinates")
    if wk_count < 4:
        warnings.append(f"{gid}: wikiQueries.commonsQueries < 4 ({wk_count})")
    if len(hc.get("timeline", [])) < 4:
        warnings.append(f"{gid}: history timeline < 4")

    if mode == "single-day":
        if lm_count < 5:
            warnings.append(f"{gid}: single-day landmarks < 5 ({lm_count})")
        if fd_count < 5:
            warnings.append(f"{gid}: single-day foods < 5 ({fd_count})")
        if rv_count < 5:
            warnings.append(f"{gid}: single-day reviews < 5 ({rv_count})")
    else:
        if stage >= 2 and lm_count < 8:
            warnings.append(f"{gid}: Stage 2+ landmarks < 8 ({lm_count})")
        if stage >= 2 and rt_count < 2:
            warnings.append(f"{gid}: Stage 2+ routes < 2 ({rt_count})")
        if stage >= 3 and fd_count < 8:
            warnings.append(f"{gid}: Stage 3 foods < 8 ({fd_count})")
        if stage >= 3 and rv_count < 8:
            warnings.append(f"{gid}: Stage 3 reviews < 8 ({rv_count})")
        if stage >= 3 and tp_count < 5:
            warnings.append(f"{gid}: Stage 3 practicalTips < 5 ({tp_count})")

    # Verify all referenced local images exist
    img_refs = [guide.get("hero", {}).get("image")]
    img_refs += [x.get("image") for x in hc.get("culturalThemes", [])]
    img_refs += [x.get("image") for x in guide.get("landmarks", {}).get("items", [])]
    img_refs += [x.get("image") for x in guide.get("foods", {}).get("items", [])]
    for ref in img_refs:
        if ref and not ref.startswith("http") and not (ROOT / ref).is_file():
            warnings.append(f"{gid}: missing local image {ref}")
    return warnings


def _esc(val: Any) -> str:
    return html.escape(str(val or ""), quote=True)


def _clean_plain(val: Any) -> str:
    text = str(val or "").replace("**", "")
    text = re.sub(r"\s+", " ", text).strip()
    return text


def _build_city_seo_html(
    guide: dict[str, Any],
    all_guides: dict[str, dict[str, Any]],
    destinations: list[dict[str, Any]],
) -> str:
    gid = guide["id"]
    name = guide.get("name", gid)
    subtitle = guide.get("subtitle", "")
    overview = _clean_plain(guide.get("overview", ""))
    qf = guide.get("quickFacts", {}) or {}
    lms = guide.get("landmarks", {}).get("items", []) or []
    foods = guide.get("foods", {}).get("items", []) or []
    routes = guide.get("itineraries", {}).get("routes", []) or []
    tips = guide.get("practicalTips", []) or []

    facts_rows = []
    for k, label in (
        ("bestSeason", "最佳季节"),
        ("recommendedDays", "建议天数"),
        ("budgetPerDay", "参考日均预算"),
        ("transportTip", "交通亮点"),
    ):
        val = _clean_plain(qf.get(k, ""))
        if val:
            facts_rows.append(f"<li><strong>{_esc(label)}：</strong>{_esc(val[:140])}</li>")

    lm_rows = []
    for lm in lms[:12]:
        lm_name = _esc(lm.get("name", ""))
        lm_dist = _esc(lm.get("district", ""))
        lm_ticket = _esc(_clean_plain(lm.get("ticketInfo", ""))[:60])
        lm_desc = _esc(_clean_plain(lm.get("description", ""))[:120])
        lm_rows.append(
            f"<li><strong>{lm_name}</strong>（{lm_dist} · {lm_ticket}）— {lm_desc}</li>"
        )

    food_rows = []
    for fd in foods[:12]:
        fd_name = _esc(fd.get("name", ""))
        fd_type = _esc(fd.get("type", ""))
        fd_price = _esc(_clean_plain(fd.get("avgPrice", ""))[:30])
        must = "、".join(fd.get("mustOrder", [])[:3])
        food_rows.append(
            f"<li><strong>{fd_name}</strong>（{fd_type} · {fd_price}）"
            + (f" — 必点：{_esc(must)}" if must else "")
            + "</li>"
        )

    route_rows = []
    for idx, rt in enumerate(routes[:3], 1):
        stops_txt = " → ".join(_esc(st.get("place", "")) for st in rt.get("stops", [])[:8])
        route_rows.append(
            f"<section><h3>Day {idx} · {_esc(rt.get('title', '经典漫游'))}</h3><p>{stops_txt}</p></section>"
        )

    tip_rows = []
    for tp in tips[:6]:
        tip_rows.append(
            f"<li><strong>{_esc(_clean_plain(tp.get('title', '')))}：</strong>"
            f"{_esc(_clean_plain(tp.get('detail', ''))[:140])}</li>"
        )

    sibling_links = []
    for dest in destinations:
        did = dest.get("id", "")
        if did in all_guides and did != gid:
            dname = _esc(all_guides[did].get("name", did))
            sibling_links.append(f'<a href="/city/{_esc(did)}/">{dname}攻略</a>')

    parts = [
        '<article class="seo-prerender" style="max-width:960px;margin:0 auto;padding:24px 20px;">',
        f"<h1>{_esc(name)}旅游攻略 · {_esc(subtitle)}</h1>",
        f"<p>{_esc(overview)}</p>",
    ]
    if facts_rows:
        parts.append("<h2>行前速览</h2><ul>" + "".join(facts_rows) + "</ul>")
    if lm_rows:
        parts.append(f"<h2>核心打卡点（{len(lms)} 处）</h2><ul>" + "".join(lm_rows) + "</ul>")
    if food_rows:
        parts.append(f"<h2>地道老字号美食（{len(foods)} 家）</h2><ul>" + "".join(food_rows) + "</ul>")
    if route_rows:
        parts.append(f"<h2>{len(routes[:3])} 日不绕路路线</h2>" + "".join(route_rows))
    if tip_rows:
        parts.append("<h2>预约与避坑贴士</h2><ul>" + "".join(tip_rows) + "</ul>")
    if sibling_links:
        parts.append(
            '<h2>更多城市攻略</h2><nav aria-label="其他城市攻略">'
            + " · ".join(sibling_links)
            + "</nav>"
        )
    parts.append("</article>")
    return "\n".join(parts)


def _build_city_jsonld(guide: dict[str, Any], canonical_url: str, hero_url: str, description: str) -> str:
    gid = guide["id"]
    name = guide.get("name", gid)
    geo = guide.get("geo", {}) or {}
    lms = guide.get("landmarks", {}).get("items", []) or []
    foods = guide.get("foods", {}).get("items", []) or []

    dest_node: dict[str, Any] = {
        "@type": "TouristDestination",
        "name": f"{name} · {guide.get('subtitle', '')}",
        "description": description,
        "url": canonical_url,
        "image": hero_url,
        "touristType": (guide.get("hero", {}).get("tags") or [])[:5],
    }
    if geo.get("lat") is not None and geo.get("lng") is not None:
        dest_node["geo"] = {
            "@type": "GeoCoordinates",
            "latitude": geo["lat"],
            "longitude": geo["lng"],
        }

    item_elements = []
    pos = 1
    for lm in lms[:8]:
        item_elements.append(
            {
                "@type": "ListItem",
                "position": pos,
                "item": {
                    "@type": "TouristAttraction",
                    "name": lm.get("name", ""),
                    "description": _clean_plain(lm.get("description", ""))[:100],
                },
            }
        )
        pos += 1
    for fd in foods[:6]:
        item_elements.append(
            {
                "@type": "ListItem",
                "position": pos,
                "item": {
                    "@type": "Restaurant",
                    "name": fd.get("name", ""),
                    "servesCuisine": _clean_plain(fd.get("type", "本地风味")),
                },
            }
        )
        pos += 1

    graph = [
        dest_node,
        {
            "@type": "BreadcrumbList",
            "itemListElement": [
                {"@type": "ListItem", "position": 1, "name": "瑜游记首页", "item": f"{SITE_ORIGIN}/"},
                {"@type": "ListItem", "position": 2, "name": f"{name}攻略", "item": canonical_url},
            ],
        },
        {
            "@type": "ItemList",
            "name": f"{name}核心打卡与地道老店",
            "itemListElement": item_elements,
        },
    ]
    raw = json.dumps({"@context": "https://schema.org", "@graph": graph}, ensure_ascii=False)
    return raw.replace("</", "<\\/")


def generate_seo_pages_and_sitemap(
    guides: dict[str, dict[str, Any]],
    destinations: list[dict[str, Any]],
    built_at: str,
) -> int:
    template_path = ROOT / "index.html"
    if not template_path.is_file():
        return 0
    template = template_path.read_text(encoding="utf-8")
    today_iso = built_at[:10] if built_at else datetime.datetime.now().strftime("%Y-%m-%d")

    generated = 0
    sitemap_urls = [
        f"  <url><loc>{SITE_ORIGIN}/</loc><lastmod>{today_iso}</lastmod><changefreq>daily</changefreq><priority>1.0</priority></url>"
    ]

    for dest in destinations:
        gid = dest.get("id", "")
        if gid not in guides:
            continue
        g = guides[gid]
        name = g.get("name", gid)
        subtitle = _clean_plain(g.get("subtitle", ""))
        lms = g.get("landmarks", {}).get("items", []) or []
        foods = g.get("foods", {}).get("items", []) or []
        routes = g.get("itineraries", {}).get("routes", []) or []
        route_days = max(1, min(3, len(routes)))

        top_lm = "、".join(_clean_plain(x.get("name", "")).split("（")[0].rstrip(" &")[:10] for x in lms[:3])
        top_fd = "、".join(_clean_plain(x.get("name", "")).split("（")[0].rstrip(" &")[:10] for x in foods[:2])
        qf = g.get("quickFacts", {}) or {}
        days_short = short_lead(qf.get("recommendedDays", ""), 14)
        budget_short = short_lead(qf.get("budgetPerDay", ""), 18)

        title = f"{name}旅游攻略 — 核心打卡机位、地道老店与{route_days}日不绕路路线 | 瑜游记 YuYouJi"
        desc_parts = [f"{name}（{subtitle}）实地旅行攻略"]
        if top_lm:
            desc_parts.append(f"含{top_lm}等{len(lms)}处打卡机位")
        if top_fd:
            desc_parts.append(f"{top_fd}等{len(foods)}家口碑老店")
        if days_short or budget_short:
            tail = " · ".join(p for p in (days_short, budget_short) if p)
            desc_parts.append(tail)
        description = "，".join(desc_parts)[:155]

        canonical_url = f"{SITE_ORIGIN}/city/{gid}/"
        hero_rel = str(g.get("hero", {}).get("image") or "assets/images/real/suzhou-hero.jpg").lstrip("/")
        hero_url = hero_rel if hero_rel.startswith("http") else f"{SITE_ORIGIN}/{hero_rel}"
        jsonld = _build_city_jsonld(g, canonical_url, hero_url, description)
        seo_main = _build_city_seo_html(g, guides, destinations)
        lastmod = str(g.get("lastUpdated") or today_iso)[:10]
        if not re.match(r"^\d{4}-\d{2}-\d{2}$", lastmod):
            lastmod = today_iso

        page_html = template
        page_html = page_html.replace(
            '<meta charset="UTF-8" />',
            '<meta charset="UTF-8" />\n  <base href="/" />',
            1,
        )
        page_html = re.sub(
            r"<title>.*?</title>",
            lambda _m: f"<title>{_esc(title)}</title>",
            page_html,
            count=1,
            flags=re.S,
        )
        page_html = re.sub(
            r'<meta name="description" content="[^"]*" />',
            lambda _m: f'<meta name="description" content="{_esc(description)}" />',
            page_html,
            count=1,
        )
        page_html = re.sub(
            r'<link rel="canonical" href="[^"]*" />',
            lambda _m: f'<link rel="canonical" href="{_esc(canonical_url)}" />',
            page_html,
            count=1,
        )
        page_html = re.sub(
            r'<meta property="og:title" content="[^"]*" />',
            lambda _m: f'<meta property="og:title" content="{_esc(title)}" />',
            page_html,
            count=1,
        )
        page_html = re.sub(
            r'<meta property="og:description" content="[^"]*" />',
            lambda _m: f'<meta property="og:description" content="{_esc(description)}" />',
            page_html,
            count=1,
        )
        page_html = re.sub(
            r'<meta property="og:url" content="[^"]*" />',
            lambda _m: f'<meta property="og:url" content="{_esc(canonical_url)}" />',
            page_html,
            count=1,
        )
        page_html = re.sub(
            r'<meta property="og:image" content="[^"]*" />',
            lambda _m: f'<meta property="og:image" content="{_esc(hero_url)}" />',
            page_html,
            count=1,
        )
        page_html = page_html.replace(
            "</head>",
            f'  <script type="application/ld+json">{jsonld}</script>\n</head>',
            1,
        )
        page_html = page_html.replace(
            '<main class="content-stage" id="mainContent" tabindex="-1"></main>',
            f'<main class="content-stage" id="mainContent" tabindex="-1">{seo_main}</main>',
            1,
        )
        boot_script = f'  <script>window.YUYOUJI_INITIAL_CITY = {json.dumps(gid, ensure_ascii=False)};</script>\n  <script src="data/bundle.js"></script>'
        page_html = page_html.replace('  <script src="data/bundle.js"></script>', boot_script, 1)

        write_text(ROOT / "city" / gid / "index.html", page_html)
        sitemap_urls.append(
            f"  <url><loc>{canonical_url}</loc><lastmod>{lastmod}</lastmod><changefreq>weekly</changefreq><priority>0.85</priority></url>"
        )
        generated += 1

    sitemap_xml = (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + "\n".join(sitemap_urls)
        + "\n</urlset>\n"
    )
    write_text(ROOT / "sitemap.xml", sitemap_xml)
    write_text(ROOT / "robots.txt", f"User-agent: *\nAllow: /\nSitemap: {SITE_ORIGIN}/sitemap.xml\n")
    return generated


def main() -> int:
    roadmap_path = DATA_DIR / "roadmap.json"
    changelog_path = DATA_DIR / "changelog.json"

    if not roadmap_path.exists():
        print(f"ERROR: Missing {roadmap_path}", file=sys.stderr)
        return 1

    roadmap = load_json(roadmap_path)
    changelog = load_json(changelog_path) if changelog_path.exists() else []

    guides: dict[str, dict[str, Any]] = {}
    if GUIDES_DIR.exists():
        for guide_file in sorted(GUIDES_DIR.glob("*.json")):
            data = load_json(guide_file)
            gid = data.get("id") or guide_file.stem
            data["id"] = gid
            guides[gid] = data

    # Sync roadmap statuses from existing guide files so roadmap & guides never drift
    destinations = roadmap.get("destinations", [])
    for dest in destinations:
        gid = dest["id"]
        if gid in guides:
            g = guides[gid]
            dest["status"] = g.get("status", dest.get("status", "in-progress"))
            dest["currentStage"] = g.get("currentStage", dest.get("currentStage", 1))
            dest["totalStages"] = g.get("totalStages", dest.get("totalStages", 3))
            dest["lastUpdated"] = g.get("lastUpdated", dest.get("lastUpdated"))
            if g.get("subtitle"):
                dest["tagline"] = g["subtitle"]
            if dest.get("geo") and not g.get("geo"):
                g["geo"] = dest["geo"]
            elif g.get("geo") and not dest.get("geo"):
                dest["geo"] = g["geo"]

    # Persist synced roadmap back cleanly
    write_text(roadmap_path, json.dumps(roadmap, ensure_ascii=False, indent=2) + "\n")

    # Compute stats
    completed_count = sum(1 for d in destinations if d.get("status") == "completed")
    in_progress_count = sum(1 for d in destinations if d.get("status") == "in-progress")
    planned_count = sum(1 for d in destinations if d.get("status") == "planned")
    total_landmarks = sum(len(g.get("landmarks", {}).get("items", [])) for g in guides.values())
    total_foods = sum(len(g.get("foods", {}).get("items", [])) for g in guides.values())
    total_reviews = sum(len(g.get("reviews", {}).get("items", [])) for g in guides.values())
    built_at = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")

    stats = {
        "totalPlanned": len(destinations),
        "unlockedCount": len(guides),
        "completedCount": completed_count,
        "inProgressCount": in_progress_count,
        "plannedCount": planned_count,
        "totalLandmarks": total_landmarks,
        "totalFoods": total_foods,
        "totalReviews": total_reviews,
        "totalUpdates": len(changelog),
        "builtAt": built_at,
    }

    # Enrich manifest destinations in memory without bloating data/roadmap.json on disk
    manifest_destinations: list[dict[str, Any]] = []
    for dest in destinations:
        item = dict(dest)
        gid = dest["id"]
        if gid in guides:
            g = guides[gid]
            qf = g.get("quickFacts", {})
            item["englishName"] = g.get("englishName", "")
            item["heroImage"] = g.get("hero", {}).get("image", "")
            item["tags"] = (g.get("hero", {}).get("tags") or [])[:4]
            item["daysShort"] = short_lead(qf.get("recommendedDays", ""), 16)
            item["budgetShort"] = short_lead(qf.get("budgetPerDay", ""), 20)
            item["seasonShort"] = short_lead(qf.get("bestSeason", ""), 22)
            item["landmarkCount"] = len(g.get("landmarks", {}).get("items", []))
            item["foodCount"] = len(g.get("foods", {}).get("items", []))
        manifest_destinations.append(item)

    manifest = {
        "title": roadmap.get("title"),
        "subtitle": roadmap.get("subtitle"),
        "strategy": roadmap.get("strategy"),
        "regions": roadmap.get("regions", []),
        "stats": stats,
        "destinations": manifest_destinations,
        "changelog": changelog,
    }

    bundle = {
        "manifest": manifest,
        "guides": guides,
    }

    write_text(DATA_DIR / "manifest.json", json.dumps(manifest, ensure_ascii=False, indent=2) + "\n")

    # Pre-aggregate open REST indexes for food.yuyouji.app / map.yuyouji.app / api.yuyouji.app
    all_foods: list[dict[str, Any]] = []
    all_landmarks: list[dict[str, Any]] = []
    for dest in destinations:
        gid = dest["id"]
        if gid not in guides:
            continue
        g = guides[gid]
        city_geo = g.get("geo") or dest.get("geo") or {}
        for item in g.get("foods", {}).get("items", []):
            all_foods.append(
                {
                    "cityId": gid,
                    "cityName": g["name"],
                    "region": g.get("region", dest.get("region", "")),
                    "currencyCode": city_geo.get("currencyCode", "CNY"),
                    **item,
                }
            )
        for item in g.get("landmarks", {}).get("items", []):
            all_landmarks.append(
                {
                    "cityId": gid,
                    "cityName": g["name"],
                    "region": g.get("region", dest.get("region", "")),
                    "cityGeo": city_geo,
                    **item,
                }
            )

    write_text(
        DATA_DIR / "foods.json",
        json.dumps({"builtAt": built_at, "count": len(all_foods), "items": all_foods}, ensure_ascii=False, indent=2) + "\n",
    )
    write_text(
        DATA_DIR / "landmarks.json",
        json.dumps({"builtAt": built_at, "count": len(all_landmarks), "items": all_landmarks}, ensure_ascii=False, indent=2) + "\n",
    )

    bundle_js = (
        "// Auto-generated by scripts/build_site.py — do not edit manually.\n"
        f"// Built at: {built_at}\n"
        "window.TRAVEL_ATLAS_DATA = "
        + json.dumps(bundle, ensure_ascii=False, indent=2)
        + ";\n"
    )
    write_text(DATA_DIR / "bundle.js", bundle_js)

    # Export Markdown collection archive
    COLLECTION_DIR.mkdir(parents=True, exist_ok=True)
    summary_lines = [
        f"# {roadmap.get('title', '中国大陆与港澳旅游攻略合集')}",
        "",
        f"> 自动归档时间：{built_at}  |  已收录目的地：{len(guides)}（已完成 {completed_count} · 连载中 {in_progress_count}）  |  打卡点：{total_landmarks}  |  地道美食：{total_foods}  |  真实评价：{total_reviews}",
        "",
        "## 已收录攻略目录",
        "",
    ]

    for dest in destinations:
        gid = dest["id"]
        if gid in guides:
            g = guides[gid]
            md_content = render_guide_markdown(g)
            write_text(COLLECTION_DIR / f"{gid}.md", md_content)
            badge = "✅ 已完结" if g.get("status") == "completed" else f"✍️ 连载 {g.get('currentStage', 1)}/{g.get('totalStages', 3)}"
            summary_lines.append(
                f"- [{g['name']}（{g['region']} · {badge}）](./{gid}.md) — {g.get('subtitle', '')} *(更新：{g.get('lastUpdated', '')})*"
            )

    summary_lines.extend(["", "## 后续待解锁路线图", ""])
    for dest in destinations:
        if dest["id"] not in guides:
            mode_label = "3天深度" if dest.get("mode") == "multi-day" else "1天成篇"
            summary_lines.append(
                f"- {dest['order']:02d}. **{dest['name']}**（{dest['region']} · {dest['province']} · {mode_label}）— {dest.get('tagline', '')}"
            )

    write_text(COLLECTION_DIR / "SUMMARY.md", "\n".join(summary_lines) + "\n")

    # Generate static multi-page SEO city pages (/city/<id>/index.html), sitemap.xml, and robots.txt
    seo_pages_count = generate_seo_pages_and_sitemap(guides, destinations, built_at)

    # Auto-bump PWA Service Worker cache version so daily updates refresh installed apps cleanly
    sw_path = ROOT / "sw.js"
    if sw_path.exists():
        sw_text = sw_path.read_text(encoding="utf-8")
        stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M")
        updated_sw = re.sub(
            r'const CACHE_VERSION = "shanhai-[^"]+";',
            f'const CACHE_VERSION = "shanhai-v{stamp}";',
            sw_text,
            count=1,
        )
        if updated_sw != sw_text:
            write_text(sw_path, updated_sw)

    quality_warnings: list[str] = []
    for g in guides.values():
        quality_warnings.extend(audit_guide_quality(g))

    print(
        f"Build succeeded: {len(guides)} guide(s) compiled "
        f"(completed={completed_count}, in_progress={in_progress_count}, planned={planned_count}), "
        f"landmarks={total_landmarks}, foods={total_foods}, reviews={total_reviews}, "
        f"seo_pages={seo_pages_count}, quality_warnings={len(quality_warnings)}."
    )
    for w in quality_warnings:
        print(f"  [QUALITY WARNING] {w}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
