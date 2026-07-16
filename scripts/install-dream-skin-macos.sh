#!/bin/bash

set -euo pipefail
. "$(cd "$(dirname "$0")" && pwd -P)/common-macos.sh"

NO_LAUNCH="false"
IN_PLACE="false"
while [ "$#" -gt 0 ]; do
  case "$1" in
    --no-launch) NO_LAUNCH="true"; shift ;;
    --in-place) IN_PLACE="true"; shift ;;
    *) fail "未知安装参数：$1" ;;
  esac
done

if [ "$IN_PLACE" = "false" ] && [ "$PROJECT_ROOT" != "$INSTALL_ROOT" ]; then
  TEMPORARY="$INSTALL_ROOT.installing.$$"
  /bin/rm -rf "$TEMPORARY"
  /bin/mkdir -p "$TEMPORARY" "$(dirname "$INSTALL_ROOT")"
  /usr/bin/rsync -a --exclude '.git/' --exclude '.DS_Store' --exclude 'reference/' --exclude 'verification/' "$PROJECT_ROOT/" "$TEMPORARY/"
  /bin/rm -rf "$INSTALL_ROOT"
  /bin/mv "$TEMPORARY" "$INSTALL_ROOT"
  /bin/chmod 700 "$INSTALL_ROOT"/*.command "$INSTALL_ROOT"/scripts/*.sh
  ARGS=(--in-place)
  [ "$NO_LAUNCH" = "false" ] || ARGS+=(--no-launch)
  exec "$INSTALL_ROOT/scripts/install-dream-skin-macos.sh" "${ARGS[@]}"
fi

discover_doubao_app
require_node
"$NODE" "$INJECTOR" --check-payload >/dev/null

write_launcher() {
  local target="$1" command="$2"
  if [ -e "$target" ] && ! /usr/bin/grep -q '^# DoubaoDreamSkin launcher$' "$target" 2>/dev/null; then
    fail "桌面上已有同名文件，安装器不会覆盖：$target"
  fi
  /usr/bin/printf '%s\n' '#!/bin/bash' '# DoubaoDreamSkin launcher' 'set -e' "$command" > "$target"
  /bin/chmod 700 "$target"
}

/bin/mkdir -p "$HOME/Desktop"
write_launcher "$HOME/Desktop/豆包 Dream Skin.command" "exec \"$SCRIPT_DIR/start-dream-skin-macos.sh\" --prompt-restart"
write_launcher "$HOME/Desktop/豆包 Dream Skin - 验证.command" "\"$SCRIPT_DIR/verify-dream-skin-macos.sh\" --screenshot \"$HOME/Desktop/豆包 Dream Skin 验证.png\" && /usr/bin/open \"$HOME/Desktop/豆包 Dream Skin 验证.png\""
write_launcher "$HOME/Desktop/豆包 Dream Skin - 恢复.command" "exec \"$SCRIPT_DIR/restore-dream-skin-macos.sh\" --restart-doubao"

printf '豆包 Dream Skin %s 已安装到 %s，适配豆包 %s。\n' "$SKIN_VERSION" "$PROJECT_ROOT" "$DOUBAO_VERSION"
if [ "$NO_LAUNCH" = "false" ]; then "$SCRIPT_DIR/start-dream-skin-macos.sh" --prompt-restart; fi

