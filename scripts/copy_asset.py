#!/usr/bin/env python3
"""
安全导入图片素材至 assets/images/ 目录。
用法：python3 scripts/copy_asset.py <源图片绝对路径> <目标文件名.jpg>
"""

from __future__ import annotations

import shutil
import sys
from pathlib import Path

ASSETS_DIR = Path(__file__).resolve().parent.parent / "assets" / "images"
ALLOWED_EXTS = {".jpg", ".jpeg", ".png", ".webp"}


def main() -> int:
    if len(sys.argv) != 3:
        print("Usage: python3 scripts/copy_asset.py <src_path> <target_filename>", file=sys.stderr)
        return 1

    src = Path(sys.argv[1]).expanduser().resolve()
    target_name = Path(sys.argv[2]).name

    if not src.is_file():
        print(f"ERROR: Source image does not exist: {src}", file=sys.stderr)
        return 1
    if src.suffix.lower() not in ALLOWED_EXTS or Path(target_name).suffix.lower() not in ALLOWED_EXTS:
        print(f"ERROR: Unsupported image extension: {src.suffix} -> {target_name}", file=sys.stderr)
        return 1

    ASSETS_DIR.mkdir(parents=True, exist_ok=True)
    dst = ASSETS_DIR / target_name
    shutil.copy2(src, dst)
    print(f"Copied asset -> {dst}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
