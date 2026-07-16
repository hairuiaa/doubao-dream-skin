#!/bin/bash

set -euo pipefail
. "$(cd "$(dirname "$0")" && pwd -P)/common-macos.sh"

SCREENSHOT=""
while [ "$#" -gt 0 ]; do
  case "$1" in
    --screenshot) SCREENSHOT="${2:-}"; shift 2 ;;
    *) fail "未知验证参数：$1" ;;
  esac
done

discover_doubao_app
require_node
[ -f "$STATE_PATH" ] || fail "未找到运行状态，请先启动主题。"
PORT="$(state_field port)"
ASSETS_DIR="$(state_field assetsDir 2>/dev/null || true)"
[ -n "$ASSETS_DIR" ] || ASSETS_DIR="$PROJECT_ROOT/assets"
verified_cdp_endpoint "$PORT" || fail "豆包主题调试端口不可用。"
ARGS=(--verify --port "$PORT" --assets-dir "$ASSETS_DIR" --timeout-ms 15000)
[ -z "$SCREENSHOT" ] || ARGS+=(--screenshot "$SCREENSHOT")
"$NODE" "$INJECTOR" "${ARGS[@]}"
[ -z "$SCREENSHOT" ] || printf '验证截图：%s\n' "$SCREENSHOT"
