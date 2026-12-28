#!/usr/bin/env python3
"""
将主站最新静态资源（含 Three.js 3D 引擎、NASA 卫星贴图、全量真实实景摄影与攻略数据）
同步至 mobile-app/www/ 与 mobile-app/resources/，并自动注入原生桥接与云端热更新脚本（不改动主站 index.html）。
"""

from __future__ import annotations

import argparse
import json
import shutil
from pathlib import Path

MOBILE_DIR = Path(__file__).resolve().parent.parent
ROOT_DIR = MOBILE_DIR.parent
WWW_DIR = MOBILE_DIR / "www"
RES_DIR = MOBILE_DIR / "resources"


def collect_hero_image_relpaths() -> set[str]:
    hero_rels: set[str] = set()
    guides_dir = ROOT_DIR / "data" / "guides"
    if not guides_dir.is_dir():
        return hero_rels
    for gp in sorted(guides_dir.glob("*.json")):
        try:
            g = json.loads(gp.read_text(encoding="utf-8"))
        except Exception:
            continue
        hero_img = str(g.get("hero", {}).get("image") or "").strip().lstrip("/")
        if hero_img and not hero_img.startswith("http"):
            hero_rels.add(hero_img)
    return hero_rels


def copy_tree(src: Path, dst: Path) -> None:
    if dst.exists():
        shutil.rmtree(dst)
    if src.is_dir():
        shutil.copytree(src, dst)


def main() -> int:
    parser = argparse.ArgumentParser(description="Sync YuYouJi web assets to Capacitor mobile-app/www")
    parser.add_argument(
        "--full-images",
        action="store_true",
        help="Bundle all detail spot/food JPEGs inside APK/IPA instead of slim hero-only first install",
    )
    args = parser.parse_args()

    if WWW_DIR.exists():
        shutil.rmtree(WWW_DIR)
    WWW_DIR.mkdir(parents=True, exist_ok=True)
    RES_DIR.mkdir(parents=True, exist_ok=True)

    # Copy core web & 3D vendor directories (css, js, vendor, assets)
    for folder in ("css", "js", "vendor", "assets"):
        copy_tree(ROOT_DIR / folder, WWW_DIR / folder)

    # Always prune unused legacy AI images directly under assets/images/*.jpg
    legacy_imgs_dir = WWW_DIR / "assets" / "images"
    if legacy_imgs_dir.is_dir() and (legacy_imgs_dir / "real").is_dir():
        for jpg in legacy_imgs_dir.glob("*.jpg"):
            jpg.unlink()

    # Slim First-Install Mode (default): keep only city hero covers + icons + 3D textures.
    # Detail spot/food images load online on demand and cache permanently via yuyouji-city-packs-v1.
    pruned_detail = 0
    if not args.full_images:
        real_dir = WWW_DIR / "assets" / "images" / "real"
        hero_rels = collect_hero_image_relpaths()
        hero_names = {Path(r).name for r in hero_rels}
        if real_dir.is_dir():
            for img_file in real_dir.iterdir():
                if img_file.is_file() and img_file.suffix.lower() in (".jpg", ".jpeg", ".png", ".webp"):
                    rel_posix = f"assets/images/real/{img_file.name}"
                    if rel_posix not in hero_rels and img_file.name not in hero_names:
                        img_file.unlink()
                        pruned_detail += 1

    # Copy compiled data needed by the mobile app
    www_data = WWW_DIR / "data"
    www_data.mkdir(parents=True, exist_ok=True)
    for fname in ("bundle.js", "manifest.json", "roadmap.json", "changelog.json", "foods.json", "landmarks.json"):
        src_file = ROOT_DIR / "data" / fname
        if src_file.is_file():
            shutil.copy2(src_file, www_data / fname)

    # Copy PWA manifest & bridge script
    shutil.copy2(ROOT_DIR / "manifest.webmanifest", WWW_DIR / "manifest.webmanifest")
    shutil.copy2(MOBILE_DIR / "native-bridge.js", WWW_DIR / "js" / "native-bridge.js")

    # Inject remote-config & native-bridge into mobile-app/www/index.html before api-connectors.js
    remote_cfg = json.loads((MOBILE_DIR / "remote-config.json").read_text(encoding="utf-8"))
    index_html = (ROOT_DIR / "index.html").read_text(encoding="utf-8")
    injection = (
        f"  <script>window.SHANHAI_MOBILE_CONFIG = {json.dumps(remote_cfg, ensure_ascii=False)};</script>\n"
        '  <script src="js/native-bridge.js"></script>\n'
        '  <script src="js/api-connectors.js"></script>'
    )
    target = '  <script src="js/api-connectors.js"></script>'
    assert target in index_html, "Expected api-connectors.js script tag in index.html"
    mobile_html = index_html.replace(target, injection, 1)
    (WWW_DIR / "index.html").write_text(mobile_html, encoding="utf-8")

    # Prepare Capacitor Assets source icons & splash
    icon_512 = ROOT_DIR / "assets" / "icons" / "icon-512.png"
    if icon_512.is_file():
        for name in ("icon-only.png", "icon-foreground.png", "icon.png", "splash.png", "splash-dark.png"):
            shutil.copy2(icon_512, RES_DIR / name)

    total_mb = sum(f.stat().st_size for f in WWW_DIR.rglob("*") if f.is_file()) / (1024 * 1024)
    mode_label = "full-images" if args.full_images else f"slim (pruned {pruned_detail} detail JPEGs, kept hero covers)"
    print(f"Synced mobile-app/www [{mode_label}] ({len(list(WWW_DIR.rglob('*')))} entries, {total_mb:.2f} MB) and resources/ successfully.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
