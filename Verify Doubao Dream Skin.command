#!/bin/bash

set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd -P)"
OUTPUT="$HOME/Desktop/豆包 Dream Skin 验证.png"
"$ROOT/scripts/verify-dream-skin-macos.sh" --screenshot "$OUTPUT"
/usr/bin/open "$OUTPUT"

