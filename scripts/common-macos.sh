#!/bin/bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd -P)"
INSTALL_ROOT="$HOME/.doubao/doubao-dream-skin"
STATE_ROOT="$HOME/Library/Application Support/DoubaoDreamSkin"
STATE_PATH="$STATE_ROOT/state.json"
INJECTOR="$SCRIPT_DIR/injector.mjs"
INJECTOR_LOG="$STATE_ROOT/injector.log"
INJECTOR_ERROR_LOG="$STATE_ROOT/injector-error.log"
APP_LOG="$STATE_ROOT/doubao-launch.log"
APP_ERROR_LOG="$STATE_ROOT/doubao-launch-error.log"
SKIN_VERSION="0.1.0"
INJECTOR_JOB_LABEL="com.doubao.dream-skin.injector"

fail() {
  printf '豆包 Dream Skin：%s\n' "$*" >&2
  exit 1
}

ensure_state_root() {
  /bin/mkdir -p "$STATE_ROOT"
  /bin/chmod 700 "$STATE_ROOT"
}

discover_doubao_app() {
  local candidate identifier executable browser_executable
  for candidate in "${DOUBAO_APP_BUNDLE:-}" "/Applications/Doubao.app" "$HOME/Applications/Doubao.app"; do
    [ -n "$candidate" ] || continue
    [ -f "$candidate/Contents/Info.plist" ] || continue
    identifier="$(/usr/bin/plutil -extract CFBundleIdentifier raw -o - "$candidate/Contents/Info.plist" 2>/dev/null || true)"
    if [ "$identifier" = "com.bot.pc.doubao" ]; then
      DOUBAO_BUNDLE="$candidate"
      break
    fi
  done
  [ -n "${DOUBAO_BUNDLE:-}" ] || fail "未找到官方豆包应用（com.bot.pc.doubao）。"
  executable="$(/usr/bin/plutil -extract CFBundleExecutable raw -o - "$DOUBAO_BUNDLE/Contents/Info.plist")"
  DOUBAO_EXE="$DOUBAO_BUNDLE/Contents/MacOS/$executable"
  DOUBAO_VERSION="$(/usr/bin/plutil -extract CFBundleShortVersionString raw -o - "$DOUBAO_BUNDLE/Contents/Info.plist")"
  DOUBAO_BROWSER_BUNDLE="$DOUBAO_BUNDLE/Contents/Helpers/Doubao Browser.app"
  [ -f "$DOUBAO_BROWSER_BUNDLE/Contents/Info.plist" ] || fail "豆包内嵌浏览器缺失。"
  browser_executable="$(/usr/bin/plutil -extract CFBundleExecutable raw -o - "$DOUBAO_BROWSER_BUNDLE/Contents/Info.plist")"
  DOUBAO_BROWSER_EXE="$DOUBAO_BROWSER_BUNDLE/Contents/MacOS/$browser_executable"
  [ -x "$DOUBAO_EXE" ] && [ -x "$DOUBAO_BROWSER_EXE" ] || fail "豆包可执行文件缺失。"
  export DOUBAO_BUNDLE DOUBAO_EXE DOUBAO_VERSION DOUBAO_BROWSER_BUNDLE DOUBAO_BROWSER_EXE
}

require_node() {
  local candidate major version
  for candidate in \
    "$(command -v node 2>/dev/null || true)" \
    "/Applications/Codex.app/Contents/Resources/cua_node/bin/node" \
    "/Applications/ChatGPT.app/Contents/Resources/cua_node/bin/node" \
    "$HOME/Applications/Codex.app/Contents/Resources/cua_node/bin/node"
  do
    [ -x "$candidate" ] || continue
    version="$($candidate --version 2>/dev/null || true)"
    major="${version#v}"
    major="${major%%.*}"
    case "$major" in ''|*[!0-9]*) continue ;; esac
    if [ "$major" -ge 20 ]; then
      NODE="$candidate"
      NODE_VERSION="$version"
      export NODE NODE_VERSION
      return 0
    fi
  done
  fail "需要 Node.js 20 或更高版本。Codex 已安装时会自动复用其内置 Node.js。"
}

doubao_main_pids() {
  local pid command_line
  while read -r pid command_line; do
    [ -n "$pid" ] || continue
    case "$command_line" in "$DOUBAO_EXE"*) printf '%s\n' "$pid" ;; esac
  done < <(/bin/ps -axo pid=,command=)
}

doubao_browser_main_pids() {
  local pid command_line
  while read -r pid command_line; do
    [ -n "$pid" ] || continue
    case "$command_line" in "$DOUBAO_BROWSER_EXE"*) printf '%s\n' "$pid" ;; esac
  done < <(/bin/ps -axo pid=,command=)
}

doubao_is_running() {
  [ -n "$(doubao_main_pids)" ]
}

stop_doubao() {
  local allow_force="${1:-false}" deadline pid
  doubao_is_running || return 0
  /usr/bin/osascript -e 'tell application id "com.bot.pc.doubao" to quit' >/dev/null 2>&1 || true
  /usr/bin/osascript -e 'tell application id "com.bot.pc.doubao.browser" to quit' >/dev/null 2>&1 || true
  deadline=$((SECONDS + 15))
  while doubao_is_running && [ "$SECONDS" -lt "$deadline" ]; do /bin/sleep 0.25; done
  doubao_is_running || return 0
  [ "$allow_force" = "true" ] || fail "豆包在 15 秒内仍未退出。"
  while IFS= read -r pid; do [ -n "$pid" ] && /bin/kill -TERM "$pid" 2>/dev/null || true; done < <(doubao_browser_main_pids)
  while IFS= read -r pid; do [ -n "$pid" ] && /bin/kill -TERM "$pid" 2>/dev/null || true; done < <(doubao_main_pids)
  deadline=$((SECONDS + 5))
  while doubao_is_running && [ "$SECONDS" -lt "$deadline" ]; do /bin/sleep 0.25; done
  if doubao_is_running; then
    while IFS= read -r pid; do [ -n "$pid" ] && /bin/kill -KILL "$pid" 2>/dev/null || true; done < <(doubao_browser_main_pids)
    while IFS= read -r pid; do [ -n "$pid" ] && /bin/kill -KILL "$pid" 2>/dev/null || true; done < <(doubao_main_pids)
    /bin/sleep 0.5
  fi
  doubao_is_running && fail "豆包进程无法安全关闭。"
}

listener_pids() {
  /usr/sbin/lsof -nP -iTCP:"$1" -sTCP:LISTEN -t 2>/dev/null | /usr/bin/sort -u || true
}

cdp_http_ready() {
  /usr/bin/curl --noproxy '*' --silent --fail --max-time 1 "http://127.0.0.1:$1/json/version" >/dev/null 2>&1
}

port_belongs_to_doubao() {
  local port="$1" pid command_line found="false"
  while IFS= read -r pid; do
    [ -n "$pid" ] || continue
    command_line="$(/bin/ps -p "$pid" -o command= 2>/dev/null || true)"
    case "$command_line" in
      *"Doubao Browser"*) found="true" ;;
      *) return 1 ;;
    esac
  done < <(listener_pids "$port")
  [ "$found" = "true" ]
}

verified_cdp_endpoint() {
  cdp_http_ready "$1" && port_belongs_to_doubao "$1"
}

select_available_port() {
  local candidate="$1"
  local last=$((candidate + 100))
  [ "$last" -le 65535 ] || last=65535
  while [ "$candidate" -le "$last" ]; do
    if [ -z "$(listener_pids "$candidate")" ]; then printf '%s\n' "$candidate"; return 0; fi
    candidate=$((candidate + 1))
  done
  fail "未找到可用的本机回环端口。"
}

wait_for_cdp() {
  local port="$1" deadline=$((SECONDS + 45))
  while [ "$SECONDS" -lt "$deadline" ]; do
    verified_cdp_endpoint "$port" && return 0
    /bin/sleep 0.35
  done
  return 1
}

launch_doubao_with_cdp() {
  local port="$1"
  : > "$APP_LOG"
  : > "$APP_ERROR_LOG"
  /usr/bin/open -na "$DOUBAO_BUNDLE" --args \
    --remote-debugging-address=127.0.0.1 \
    --remote-debugging-port="$port" \
    >>"$APP_LOG" 2>>"$APP_ERROR_LOG"
}

launch_doubao_normally() {
  /usr/bin/open -na "$DOUBAO_BUNDLE"
}

state_field() {
  "$NODE" -e 'const fs=require("node:fs");const s=JSON.parse(fs.readFileSync(process.argv[1],"utf8"));const v=s[process.argv[2]];if(v!==undefined&&v!==null)process.stdout.write(String(v));' "$STATE_PATH" "$1"
}

process_started_at() {
  /bin/ps -p "$1" -o lstart= 2>/dev/null | /usr/bin/awk '{$1=$1; print}'
}

write_state() {
  local port="$1" pid="$2" started="$3" assets_dir="$4"
  "$NODE" -e '
    const fs=require("node:fs");
    const [file,version,port,pid,started,injector,node,nodeVersion,bundle,appVersion,assetsDir]=process.argv.slice(1);
    const state={schemaVersion:2,skinVersion:version,port:Number(port),injectorPid:Number(pid),injectorStartedAt:started,injectorPath:injector,nodePath:node,nodeVersion,doubaoBundle:bundle,doubaoVersion:appVersion,assetsDir,createdAt:new Date().toISOString()};
    const temp=`${file}.${process.pid}.tmp`;fs.writeFileSync(temp,`${JSON.stringify(state,null,2)}\n`,{mode:0o600});fs.renameSync(temp,file);
  ' "$STATE_PATH" "$SKIN_VERSION" "$port" "$pid" "$started" "$INJECTOR" "$NODE" "$NODE_VERSION" "$DOUBAO_BUNDLE" "$DOUBAO_VERSION" "$assets_dir"
}

stop_recorded_injector() {
  /bin/launchctl remove "$INJECTOR_JOB_LABEL" >/dev/null 2>&1 || true
  [ -f "$STATE_PATH" ] || return 0
  local pid saved_start actual_start command_line
  pid="$(state_field injectorPid 2>/dev/null || true)"
  case "$pid" in ''|*[!0-9]*|0) return 0 ;; esac
  /bin/kill -0 "$pid" 2>/dev/null || return 0
  command_line="$(/bin/ps -p "$pid" -o command= 2>/dev/null || true)"
  case "$command_line" in *"$INJECTOR"*--watch*) ;; *) return 0 ;; esac
  saved_start="$(state_field injectorStartedAt 2>/dev/null || true)"
  actual_start="$(process_started_at "$pid")"
  [ -z "$saved_start" ] || [ "$saved_start" = "$actual_start" ] || return 0
  /bin/kill -TERM "$pid" 2>/dev/null || true
}

launch_injector() {
  local port="$1" assets_dir="$2" pid="" deadline=$((SECONDS + 10))
  : > "$INJECTOR_LOG"
  : > "$INJECTOR_ERROR_LOG"
  /bin/launchctl remove "$INJECTOR_JOB_LABEL" >/dev/null 2>&1 || true
  /bin/launchctl submit -l "$INJECTOR_JOB_LABEL" -o "$INJECTOR_LOG" -e "$INJECTOR_ERROR_LOG" -- \
    "$NODE" "$INJECTOR" --watch --port "$port" --assets-dir "$assets_dir" >/dev/null 2>&1 || true
  while [ "$SECONDS" -lt "$deadline" ]; do
    pid="$(/bin/launchctl print "gui/$(/usr/bin/id -u)/$INJECTOR_JOB_LABEL" 2>/dev/null | /usr/bin/awk '/^[[:space:]]*pid = [0-9]+/{print $3; exit}')"
    if [ -n "$pid" ] && /bin/kill -0 "$pid" 2>/dev/null; then
      printf '%s\n' "$pid"
      return 0
    fi
    /bin/sleep 0.2
  done
  fail "注入器启动失败，请查看 $INJECTOR_ERROR_LOG。"
}
