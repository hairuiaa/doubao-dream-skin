#!/bin/bash

set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd -P)"

/bin/bash -n "$ROOT"/*.command "$ROOT"/scripts/*.sh

NODE="$(command -v node 2>/dev/null || true)"
if [ -z "$NODE" ] && [ -x /Applications/Codex.app/Contents/Resources/cua_node/bin/node ]; then
  NODE=/Applications/Codex.app/Contents/Resources/cua_node/bin/node
fi
[ -x "$NODE" ] || { printf 'Node.js 20+ is required for tests.\n' >&2; exit 1; }

"$NODE" --check "$ROOT/scripts/injector.mjs"
"$NODE" --check "$ROOT/assets/renderer-inject.js"
PAYLOAD_REPORT="/tmp/doubao-dream-skin-payload.$$.json"
"$NODE" "$ROOT/scripts/injector.mjs" --check-payload >"$PAYLOAD_REPORT"
/usr/bin/grep -q '"pass": true' "$PAYLOAD_REPORT"
"$NODE" "$ROOT/scripts/injector.mjs" --check-payload --assets-dir "$ROOT/windows/assets" >"$PAYLOAD_REPORT"
/usr/bin/grep -q '"theme": "rose-atelier"' "$PAYLOAD_REPORT"
/bin/rm -f "$PAYLOAD_REPORT"

/usr/bin/grep -q 'chrome://doubao-chat/' "$ROOT/scripts/injector.mjs"
/usr/bin/grep -q '127.0.0.1' "$ROOT/scripts/common-macos.sh"
/usr/bin/grep -q 'com.bot.pc.doubao' "$ROOT/scripts/common-macos.sh"
if /usr/bin/grep -R '/Applications/Doubao.app.*Contents.*=' "$ROOT/scripts" >/dev/null 2>&1; then
  printf 'Scripts appear to write into the Doubao app bundle.\n' >&2
  exit 1
fi

printf 'All Doubao Dream Skin static tests passed.\n'
