#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
PORT="${1:-8765}"
exec python3 scripts/server.py "${PORT}"
