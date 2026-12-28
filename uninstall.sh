#!/usr/bin/env sh
set -eu

DEST="${OMC_INSTALL_DIR:-${XDG_BIN_HOME:-$HOME/.local/bin}}"
TARGET="$DEST/omc"
if [ ! -e "$TARGET" ]; then
  echo "oh-my-cli is not installed at $TARGET"
  exit 0
fi
rm -f "$TARGET"
echo "Removed $TARGET"
echo "Any PATH entry for $DEST was left unchanged."
