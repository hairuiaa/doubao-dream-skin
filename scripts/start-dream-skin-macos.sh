#!/bin/bash

set -euo pipefail
. "$(cd "$(dirname "$0")" && pwd -P)/common-macos.sh"

PORT=9461
RESTART_EXISTING="false"
PROMPT_RESTART="false"
ASSETS_DIR="$PROJECT_ROOT/windows/assets"
[ -f "$ASSETS_DIR/theme.json" ] || ASSETS_DIR="$PROJECT_ROOT/assets"
while [ "$#" -gt 0 ]; do
  case "$1" in
    --port) PORT="${2:-}"; shift 2 ;;
    --restart-existing) RESTART_EXISTING="true"; shift ;;
    --prompt-restart) PROMPT_RESTART="true"; shift ;;
    --assets-dir) ASSETS_DIR="${2:-}"; shift 2 ;;
    *) fail "未知启动参数：$1" ;;
  esac
done
case "$PORT" in ''|*[!0-9]*) fail "端口无效：$PORT" ;; esac

discover_doubao_app
require_node
ensure_state_root
[ -d "$ASSETS_DIR" ] || fail "主题目录不存在：$ASSETS_DIR"
ASSETS_DIR="$(cd "$ASSETS_DIR" && pwd -P)"
"$NODE" "$INJECTOR" --check-payload --assets-dir "$ASSETS_DIR" >/dev/null

if verified_cdp_endpoint "$PORT"; then
  stop_recorded_injector || true
else
  if doubao_is_running; then
    if [ "$PROMPT_RESTART" = "true" ] && [ "$RESTART_EXISTING" = "false" ]; then
      /usr/bin/osascript -e 'display dialog "豆包需要重启一次才能应用 Dream Skin。请先确认没有仍在编辑的消息。" buttons {"取消", "重启并应用"} default button "重启并应用" with title "豆包 Dream Skin"' >/dev/null || fail "已取消启动。"
      RESTART_EXISTING="true"
    fi
    [ "$RESTART_EXISTING" = "true" ] || fail "豆包正在运行。请先退出，或传入 --restart-existing。"
    stop_doubao true
  fi
  PORT="$(select_available_port "$PORT")"
  printf '正在使用本机回环端口 %s 启动豆包…\n' "$PORT"
  launch_doubao_with_cdp "$PORT"
  wait_for_cdp "$PORT" || fail "豆包没有开放预期的调试端口。请查看 $APP_ERROR_LOG。"
fi

if [ -f "$STATE_PATH" ]; then stop_recorded_injector || true; /bin/rm -f "$STATE_PATH"; fi
INJECTOR_PID="$(launch_injector "$PORT" "$ASSETS_DIR")"
INJECTOR_STARTED="$(process_started_at "$INJECTOR_PID")"
write_state "$PORT" "$INJECTOR_PID" "$INJECTOR_STARTED" "$ASSETS_DIR"

set +e
"$NODE" "$INJECTOR" --once --port "$PORT" --assets-dir "$ASSETS_DIR" --timeout-ms 20000 >/tmp/doubao-dream-skin-verify.$$.json 2>"$STATE_ROOT/verify-error.log"
VERIFY_CODE=$?
set -e
if [ "$VERIFY_CODE" -ne 0 ]; then
  stop_recorded_injector || true
  /bin/rm -f "$STATE_PATH" /tmp/doubao-dream-skin-verify.$$.json
  fail "主题注入验证失败，请查看 $STATE_ROOT/verify-error.log。"
fi
/bin/rm -f /tmp/doubao-dream-skin-verify.$$.json
printf '豆包 Dream Skin %s 已启用。\n' "$SKIN_VERSION"
