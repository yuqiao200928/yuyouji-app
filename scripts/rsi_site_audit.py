#!/usr/bin/env python3
"""
瑜游记 (yuyouji.app) · 0-Token RSI 健康审计、超标图片自动瘦身与 Round-2 进化路由器

用法：
  python3 /Users/yuqiao/Desktop/旅游网站/scripts/rsi_site_audit.py [--slim]
"""

from __future__ import annotations

import argparse
import datetime
import json
import subprocess
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
ROADMAP_PATH = DATA_DIR / "roadmap.json"
CHANGELOG_PATH = DATA_DIR / "changelog.json"
GUIDES_DIR = DATA_DIR / "guides"
HEALTH_PATH = DATA_DIR / "rsi_health.json"
IMG_DIRS = [ROOT / "assets" / "images" / "real", ROOT / "assets" / "images"]

OVERWEIGHT_BYTES = 220 * 1024
TARGET_BYTES = 200 * 1024

ROUND2_CANDIDATE_POOL = [
    {"id": "chongzuo", "name": "崇左", "region": "华南", "province": "广西壮族自治区", "mode": "single-day", "tagline": "德天跨国瀑布、喀斯特峰林与中越边关慢时光"},
    {"id": "altay", "name": "阿勒泰", "region": "西北", "province": "新疆维吾尔自治区", "mode": "multi-day", "tagline": "喀纳斯晨雾、禾木白桦林与北疆牧歌秘境"},
    {"id": "tengchong", "name": "腾冲", "region": "西南", "province": "云南省", "mode": "single-day", "tagline": "和顺古镇、火山地热温泉与银杏村秋色"},
    {"id": "fenghuang", "name": "凤凰古城", "region": "华中", "province": "湖南省", "mode": "single-day", "tagline": "沱江吊脚楼夜景与湘西苗寨烟雨"},
    {"id": "kaiping", "name": "开平碉楼", "region": "华南", "province": "广东省", "mode": "single-day", "tagline": "岭南稻田间的百年中西合璧侨乡城堡"},
    {"id": "wuyuan", "name": "婺源", "region": "华东", "province": "江西省", "mode": "single-day", "tagline": "晒秋篁岭、油菜花梯田与徽派古村落"},
    {"id": "zhangzhou", "name": "漳州", "region": "华东", "province": "福建省", "mode": "single-day", "tagline": "闽南骑楼老街、东山岛海风与南靖土楼群"},
    {"id": "weihai", "name": "威海", "region": "华北", "province": "山东省", "mode": "single-day", "tagline": "环海路悬崖灯塔、刘公岛与冬日天鹅湾"},
    {"id": "ili", "name": "伊犁", "region": "西北", "province": "新疆维吾尔自治区", "mode": "multi-day", "tagline": "赛里木湖蓝冰与夏草、那拉提空中草原与伊宁六星街"},
    {"id": "shaoxing", "name": "绍兴", "region": "华东", "province": "浙江省", "mode": "single-day", "tagline": "鲁迅故里乌篷船、书圣故里墨池与黄酒小镇"},
    {"id": "jingmai-puer", "name": "景迈山与普洱", "region": "西南", "province": "云南省", "mode": "single-day", "tagline": "千年古茶林云海、糯干古寨与云南咖啡庄园"},
    {"id": "fuzhou", "name": "福州", "region": "华东", "province": "福建省", "mode": "single-day", "tagline": "三坊七巷坊巷烟火、烟台山老洋房与闽江暮色"},
    {"id": "beihai-weizhou", "name": "北海与涠洲岛", "region": "华南", "province": "广西壮族自治区", "mode": "multi-day", "tagline": "火山岩海蚀崖、侨港糖水夜市与百年骑楼老街"},
    {"id": "gannan", "name": "甘南", "region": "西北", "province": "甘肃省", "mode": "multi-day", "tagline": "扎尕那石城晨雾、拉卜楞寺转经长廊与桑科草原"},
    {"id": "enshi", "name": "恩施", "region": "华中", "province": "湖北省", "mode": "single-day", "tagline": "恩施大峡谷一炷香、屏山峡谷悬浮船与土家风味"},
    {"id": "ningbo", "name": "宁波", "region": "华东", "province": "浙江省", "mode": "single-day", "tagline": "天一阁藏书楼、东钱湖山水与东海小海鲜"},
    {"id": "xishuangbanna", "name": "西双版纳", "region": "西南", "province": "云南省", "mode": "multi-day", "tagline": "中科院热带植物园、傣族园澜沧江与星光夜市"},
    {"id": "hulunbuir", "name": "呼伦贝尔", "region": "东北", "province": "内蒙古自治区", "mode": "multi-day", "tagline": "莫日格勒河九曲草原、额尔古纳湿地与满洲里边城"},
]


def sips_compress(path: Path, max_dim: int, quality: int) -> bool:
    tmp = path.with_suffix(".rsi.tmp.jpg")
    cmd = [
        "sips",
        "-Z", str(max_dim),
        "-s", "format", "jpeg",
        "-s", "formatOptions", str(quality),
        str(path),
        "--out", str(tmp),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode == 0 and tmp.exists() and tmp.stat().st_size > 10 * 1024:
        if tmp.stat().st_size < path.stat().st_size:
            tmp.replace(path)
            return True
    if tmp.exists():
        tmp.unlink()
    return False


def slim_image_if_needed(path: Path) -> tuple[bool, int]:
    """Compress overweight JPEG to <= TARGET_BYTES while guaranteeing valid output > 10 KB."""
    before = path.stat().st_size
    if before <= OVERWEIGHT_BYTES:
        return False, 0

    attempts = [(1080, 66), (1000, 60), (960, 54), (880, 48)]
    for dim, qual in attempts:
        if path.stat().st_size <= TARGET_BYTES:
            break
        sips_compress(path, dim, qual)

    after = path.stat().st_size
    saved = max(0, before - after)
    return saved > 0, saved


def collect_images() -> list[Path]:
    seen: set[Path] = set()
    result: list[Path] = []
    for d in IMG_DIRS:
        if not d.is_dir():
            continue
        for p in sorted(d.glob("*")):
            if p.is_file() and p.suffix.lower() in (".jpg", ".jpeg") and p not in seen:
                seen.add(p)
                result.append(p)
    return result


def audit_guides(roadmap: dict[str, Any]) -> dict[str, Any]:
    missing_images: list[str] = []
    missing_coords: list[str] = []
    completed_list: list[tuple[str, str, str]] = []
    in_progress_list: list[dict[str, Any]] = []
    planned_list: list[dict[str, Any]] = []

    for dest in roadmap.get("destinations", []):
        did = dest["id"]
        st = dest.get("status", "planned")
        if st == "in-progress":
            in_progress_list.append(dest)
        elif st == "planned":
            planned_list.append(dest)
        elif st == "completed":
            completed_list.append((str(dest.get("lastUpdated") or "0000-00-00"), did, dest.get("name", did)))

        gp = GUIDES_DIR / f"{did}.json"
        if st == "planned" or not gp.is_file():
            continue
        g = json.loads(gp.read_text(encoding="utf-8"))

        hero_img = g.get("hero", {}).get("image")
        for im in [hero_img] + [x.get("image") for x in g.get("landmarks", {}).get("items", [])] + [x.get("image") for x in g.get("foods", {}).get("items", [])]:
            if im and not str(im).startswith("http") and not (ROOT / str(im)).is_file():
                missing_images.append(f"{did}:{im}")

        for rt in g.get("itineraries", {}).get("routes", []):
            for stop in rt.get("stops", []):
                if stop.get("lat") is None or stop.get("lng") is None:
                    missing_coords.append(f"{did}:{stop.get('place', 'unknown')}")

    completed_list.sort(key=lambda x: x[0])
    return {
        "completed_count": len(completed_list),
        "in_progress_count": len(in_progress_list),
        "planned_count": len(planned_list),
        "in_progress": in_progress_list,
        "planned": planned_list,
        "oldest_completed": [{"id": d, "name": n, "lastUpdated": u} for u, d, n in completed_list[:5]],
        "missing_images": missing_images,
        "missing_coords": missing_coords,
    }


def audit_self_optimization(roadmap: dict[str, Any]) -> dict[str, Any]:
    duplicate_images: list[dict[str, Any]] = []
    missing_ssg_pages: list[str] = []
    thin_guides: list[dict[str, Any]] = []

    for dest in roadmap.get("destinations", []):
        did = dest["id"]
        if dest.get("status") == "planned":
            continue
        gp = GUIDES_DIR / f"{did}.json"
        if not gp.is_file():
            continue
        g = json.loads(gp.read_text(encoding="utf-8"))

        if not (ROOT / "city" / did / "index.html").is_file():
            missing_ssg_pages.append(did)

        seen_imgs: dict[str, int] = {}
        refs = (
            [g.get("hero", {}).get("image")]
            + [x.get("image") for x in g.get("historyAndCulture", {}).get("culturalThemes", [])]
            + [x.get("image") for x in g.get("landmarks", {}).get("items", [])]
            + [x.get("image") for x in g.get("foods", {}).get("items", [])]
        )
        for ref in refs:
            if not ref:
                continue
            key = str(ref).strip()
            seen_imgs[key] = seen_imgs.get(key, 0) + 1
        dups = [k for k, cnt in seen_imgs.items() if cnt > 1]
        if dups:
            duplicate_images.append({"city_id": did, "name": g.get("name", did), "duplicates": dups})

        hints: list[str] = []
        if dest.get("status") == "completed":
            tips_cnt = len(g.get("practicalTips", []))
            if tips_cnt < 6:
                hints.append(f"实用贴士仅 {tips_cnt} 条（建议扩至 >=6 条）")
            missing_photo = [x.get("name", "") for x in g.get("landmarks", {}).get("items", []) if not x.get("photoSpot")]
            if missing_photo:
                hints.append(f"{len(missing_photo)} 处打卡点缺 photoSpot 机位指引")
            missing_must = [x.get("name", "") for x in g.get("foods", {}).get("items", []) if not x.get("mustOrder")]
            if missing_must:
                hints.append(f"{len(missing_must)} 家老店缺 mustOrder 招牌必点")
        if hints:
            thin_guides.append({"city_id": did, "name": g.get("name", did), "hints": hints})

    return {
        "duplicate_images_city_count": len(duplicate_images),
        "duplicate_images": duplicate_images[:10],
        "missing_ssg_pages": missing_ssg_pages,
        "thin_guides_count": len(thin_guides),
        "thin_guides": thin_guides[:12],
    }


def compute_next_recommendation(
    roadmap: dict[str, Any],
    guide_stats: dict[str, Any],
    changelog: list[dict[str, Any]] | None = None,
    self_opt: dict[str, Any] | None = None,
) -> dict[str, Any]:
    if guide_stats["in_progress"]:
        nxt = guide_stats["in_progress"][0]
        next_stage = int(nxt.get("currentStage", 1)) + 1
        return {
            "phase": "round1_continue",
            "action": "advance_stage",
            "city_id": nxt["id"],
            "city_name": nxt["name"],
            "detail": f"继续推进连载中城市【{nxt['name']}】Stage {next_stage}/{nxt.get('totalStages', 3)}",
        }
    if guide_stats["planned"]:
        ordered = sorted(guide_stats["planned"], key=lambda x: int(x.get("order", 999)))
        nxt = ordered[0]
        label = "Stage 1/3" if nxt.get("mode") == "multi-day" else "单日完整成篇"
        return {
            "phase": "round1_unlock",
            "action": "unlock_city",
            "city_id": nxt["id"],
            "city_name": nxt["name"],
            "detail": f"按 order 开启下一站【{nxt['name']}】（{label}）",
        }

    # Round 2: strictly alternate 1:1 between freshness audit and hidden-gem city expansion
    existing_ids = {d["id"] for d in roadmap.get("destinations", [])}
    unadded = [c for c in ROUND2_CANDIDATE_POOL if c["id"] not in existing_ids]
    oldest = guide_stats["oldest_completed"][0] if guide_stats["oldest_completed"] else None
    latest_entry = (changelog or [{}])[0] if changelog else {}
    latest_stage = str(latest_entry.get("stage", ""))
    last_was_refresh = ("保鲜" in latest_stage) or ("复查" in latest_stage)

    if unadded and (last_was_refresh or not oldest):
        cand = unadded[0]
        return {
            "phase": "round2_expand",
            "action": "add_new_city",
            "city_id": cand["id"],
            "city_name": cand["name"],
            "candidate": cand,
            "detail": f"上一轮已完成保鲜复查：本轮切换扩荒，追加宝藏小城【{cand['name']}】至 roadmap.json 并开启编写（候选池余 {len(unadded)} 城）",
        }
    if oldest:
        opt_hints: list[str] = []
        if self_opt:
            for item in self_opt.get("duplicate_images", []):
                if item["city_id"] == oldest["id"]:
                    opt_hints.append(f"存在 {len(item['duplicates'])} 处跨栏共用图片需去重替换")
            for item in self_opt.get("thin_guides", []):
                if item["city_id"] == oldest["id"]:
                    opt_hints.extend(item["hints"])
        hint_suffix = f"；自检补强：{'、'.join(opt_hints)}" if opt_hints else ""
        return {
            "phase": "round2_refresh",
            "action": "refresh_oldest_guide",
            "city_id": oldest["id"],
            "city_name": oldest["name"],
            "optimization_hints": opt_hints,
            "detail": f"优先对最早更新城市【{oldest['name']}】（上次更新 {oldest['lastUpdated']}）做门票/预约/闭店时效保鲜复查{hint_suffix}",
        }
    return {
        "phase": "idle",
        "action": "manual_review",
        "detail": "无待办城市",
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="YuYouJi RSI Site Audit & Image Slimmer")
    parser.add_argument("--slim", action="store_true", help="Compress overweight JPEGs (>220 KB) down to <=200 KB")
    args = parser.parse_args()

    imgs = collect_images()
    before_bytes = sum(p.stat().st_size for p in imgs)
    overweight_before = [p for p in imgs if p.stat().st_size > OVERWEIGHT_BYTES]

    slimmed_count = 0
    saved_bytes = 0
    if args.slim and overweight_before:
        for p in overweight_before:
            changed, saved = slim_image_if_needed(p)
            if changed:
                slimmed_count += 1
                saved_bytes += saved

    imgs_after = collect_images()
    after_bytes = sum(p.stat().st_size for p in imgs_after)
    overweight_after = [
        {"path": str(p.relative_to(ROOT)), "size_kb": round(p.stat().st_size / 1024, 1)}
        for p in imgs_after
        if p.stat().st_size > OVERWEIGHT_BYTES
    ]

    roadmap = json.loads(ROADMAP_PATH.read_text(encoding="utf-8"))
    changelog = json.loads(CHANGELOG_PATH.read_text(encoding="utf-8")) if CHANGELOG_PATH.is_file() else []
    guide_stats = audit_guides(roadmap)
    self_opt = audit_self_optimization(roadmap)
    next_rec = compute_next_recommendation(roadmap, guide_stats, changelog, self_opt)
    existing_ids = {d["id"] for d in roadmap.get("destinations", [])}
    candidate_pool_remaining = len([c for c in ROUND2_CANDIDATE_POOL if c["id"] not in existing_ids])

    health = {
        "schema_version": "1.1",
        "audited_at": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "images": {
            "total_jpeg_count": len(imgs_after),
            "before_total_mb": round(before_bytes / (1024 * 1024), 2),
            "after_total_mb": round(after_bytes / (1024 * 1024), 2),
            "slimmed_count": slimmed_count,
            "saved_mb": round(saved_bytes / (1024 * 1024), 2),
            "overweight_before_count": len(overweight_before),
            "overweight_after_count": len(overweight_after),
            "overweight_after": overweight_after[:20],
        },
        "guides": {
            "total_planned": len(roadmap.get("destinations", [])),
            "completed_count": guide_stats["completed_count"],
            "in_progress_count": guide_stats["in_progress_count"],
            "planned_count": guide_stats["planned_count"],
            "candidate_pool_remaining": candidate_pool_remaining,
            "oldest_completed": guide_stats["oldest_completed"],
            "missing_images": guide_stats["missing_images"],
            "missing_coords": guide_stats["missing_coords"],
        },
        "self_optimization": self_opt,
        "next_evolution_recommendation": next_rec,
    }
    HEALTH_PATH.write_text(json.dumps(health, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    print(
        f"RSI audit done: images={len(imgs_after)} ({health['images']['before_total_mb']}MB -> "
        f"{health['images']['after_total_mb']}MB, slimmed={slimmed_count}, saved={health['images']['saved_mb']}MB, "
        f"overweight_after={len(overweight_after)}), "
        f"guides={guide_stats['completed_count']} completed / {guide_stats['in_progress_count']} in-progress / {guide_stats['planned_count']} planned, "
        f"missing_imgs={len(guide_stats['missing_images'])}, missing_coords={len(guide_stats['missing_coords'])}."
    )
    print(f"Next recommendation: [{next_rec.get('phase')}] {next_rec.get('detail')}")
    print(f"Health report written: {HEALTH_PATH}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
