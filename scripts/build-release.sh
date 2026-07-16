#!/bin/bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
VERSION="$(node -p "require('$ROOT_DIR/package.json').version")"
DIST_DIR="$ROOT_DIR/dist"
PACKAGE_NAME="doubao-dream-skin-$VERSION"
ARCHIVE_PATH="$DIST_DIR/$PACKAGE_NAME.zip"
CHECKSUM_PATH="$ARCHIVE_PATH.sha256"

if ! git -C "$ROOT_DIR" rev-parse --verify HEAD >/dev/null 2>&1; then
  echo "发布包需要基于已提交的 Git HEAD。" >&2
  exit 1
fi

mkdir -p "$DIST_DIR"
rm -f "$ARCHIVE_PATH" "$CHECKSUM_PATH"

git -C "$ROOT_DIR" archive \
  --format=zip \
  --prefix="$PACKAGE_NAME/" \
  --output="$ARCHIVE_PATH" \
  HEAD

(
  cd "$DIST_DIR"
  shasum -a 256 "$(basename "$ARCHIVE_PATH")" > "$(basename "$CHECKSUM_PATH")"
)

echo "发布包：$ARCHIVE_PATH"
echo "校验值：$CHECKSUM_PATH"
