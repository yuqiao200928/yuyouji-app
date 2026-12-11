#!/usr/bin/env python3
"""
瑜游记 (yuyouji.app) · 每日自动构建并发布到 GitHub -> Cloudflare Pages
用法：python3 /Users/yuqiao/Desktop/旅游网站/scripts/publish_daily.py [提交说明]
"""

from __future__ import annotations

import datetime
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def run(cmd: list[str]) -> subprocess.CompletedProcess[str]:
    return subprocess.run(cmd, cwd=str(ROOT), text=True, capture_output=True)


def main() -> int:
    # 1. Rebuild static bundle, manifest, PWA SW cache version, and Markdown collection
    build = run([sys.executable, str(ROOT / "scripts" / "build_site.py")])
    print(build.stdout.strip())
    if build.returncode != 0:
        print(build.stderr.strip(), file=sys.stderr)
        return build.returncode

    # 2. Check git status and commit any new changes
    status = run(["git", "status", "--porcelain"])
    if status.returncode != 0:
        print(status.stderr.strip(), file=sys.stderr)
        return status.returncode

    today = datetime.datetime.now().strftime("%Y-%m-%d")
    msg = sys.argv[1].strip() if len(sys.argv) > 1 and sys.argv[1].strip() else f"Daily travel guide update ({today})"
    if status.stdout.strip():
        add = run(["git", "add", "-A"])
        if add.returncode != 0:
            print(add.stderr.strip(), file=sys.stderr)
            return add.returncode
        commit = run(["git", "commit", "-m", msg])
        if commit.returncode != 0:
            print(commit.stdout.strip(), commit.stderr.strip(), file=sys.stderr)
            return commit.returncode

    # 3. Check if local main has commits not yet pushed to origin/main
    ahead = run(["git", "rev-list", "--count", "origin/main..HEAD"])
    if ahead.returncode == 0 and ahead.stdout.strip() == "0":
        print("No repository changes to publish.")
        return 0

    push = run(["git", "push", "origin", "main"])
    if push.returncode != 0:
        print(push.stdout.strip(), push.stderr.strip(), file=sys.stderr)
        return push.returncode

    print(f"Published cleanly to origin/main -> https://yuyouji.app ({msg})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
