#!/bin/bash

set -euo pipefail
. "$(cd "$(dirname "$0")" && pwd -P)/common-macos.sh"

RESTART="false"
while [ "$#" -gt 0 ]; do
  case "$1" in
    --restart-doubao) RESTART="true"; shift ;;
    *) fail "未知恢复参数：$1" ;;
  esac
done

discover_doubao_app
require_node
ensure_state_root
if [ -f "$STATE_PATH" ]; then
  PORT="$(state_field port 2>/dev/null || true)"
  if [ -n "$PORT" ] && verified_cdp_endpoint "$PORT"; then
    "$NODE" "$INJECTOR" --remove --port "$PORT" --timeout-ms 8000 >/dev/null 2>&1 || true
  fi
  stop_recorded_injector || true
  /bin/rm -f "$STATE_PATH"
fi
printf '豆包 Dream Skin 已移除。\n'
if [ "$RESTART" = "true" ]; then
  stop_doubao true
  launch_doubao_normally
fi

