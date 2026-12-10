#!/usr/bin/env sh
set -eu

REPO="wosledon/oh-my-cli"
VERSION="${1:-}"

case "$(uname -s)" in
  Linux|Darwin) ;;
  *) echo "This installer supports Linux and macOS. Use install.ps1 on Windows." >&2; exit 1 ;;
esac

case "$(uname -m)" in
  x86_64|amd64) ARCH="x64" ;;
  aarch64|arm64) ARCH="arm64" ;;
  *) echo "Unsupported architecture: $(uname -m)" >&2; exit 1 ;;
esac

if [ -z "$VERSION" ]; then
  VERSION=$(curl -fsSL -H "User-Agent: oh-my-cli-installer" "https://api.github.com/repos/$REPO/releases/latest" | grep -m1 '"tag_name"' | sed -E 's/.*"tag_name": *"v?([^"]+)".*/\1/')
fi

PLATFORM="linux"
[ "$(uname -s)" = "Darwin" ] && PLATFORM="macos"
ASSET="omc-$PLATFORM-$ARCH.tar.gz"
BASE="https://github.com/$REPO/releases/download/v$VERSION"
TMP_DIR=$(mktemp -d)
trap 'rm -rf "$TMP_DIR"' EXIT
cd "$TMP_DIR"

curl -fsSL -H "User-Agent: oh-my-cli-installer" "$BASE/$ASSET" -o "$ASSET"
curl -fsSL -H "User-Agent: oh-my-cli-installer" "$BASE/SHA256SUMS" -o SHA256SUMS
EXPECTED=$(awk -v asset="$ASSET" '$2 == asset { print $1 }' SHA256SUMS)
if [ -z "$EXPECTED" ]; then
  echo "Checksum for $ASSET was not found." >&2
  exit 1
fi
if [ "$(uname -s)" = "Darwin" ]; then
  ACTUAL=$(shasum -a 256 "$ASSET" | awk '{ print $1 }')
else
  ACTUAL=$(sha256sum "$ASSET" | awk '{ print $1 }')
fi
if [ "$EXPECTED" != "$ACTUAL" ]; then
  echo "Checksum verification failed for $ASSET." >&2
  exit 1
fi

mkdir extracted
tar -xzf "$ASSET" -C extracted
BIN=$(find extracted -type f -name 'omc-*' | head -n 1)
if [ -z "$BIN" ]; then
  echo "An omc executable was not found in the release archive." >&2
  exit 1
fi

DEST="${XDG_BIN_HOME:-$HOME/.local/bin}"
mkdir -p "$DEST"
install -m 0755 "$BIN" "$DEST/omc"

SHELL_NAME=$(basename "${SHELL:-}")
if [ -z "$SHELL_NAME" ] || [ "$SHELL_NAME" = "sh" ]; then
  if [ -f "$HOME/.zshrc" ]; then
    SHELL_NAME="zsh"
  elif [ -f "$HOME/.config/fish/config.fish" ]; then
    SHELL_NAME="fish"
  else
    SHELL_NAME="bash"
  fi
fi

case "$SHELL_NAME" in
  zsh)
    PROFILE="$HOME/.zshrc"
    PATH_LINE="export PATH=\"$DEST:\$PATH\""
    ;;
  fish)
    PROFILE="$HOME/.config/fish/config.fish"
    PATH_LINE="set -gx PATH \"$DEST \$PATH\""
    ;;
  *)
    PROFILE="$HOME/.bashrc"
    PATH_LINE="export PATH=\"$DEST:\$PATH\""
    ;;
esac
touch "$PROFILE"
if ! grep -Fq "$DEST" "$PROFILE" 2>/dev/null; then
  printf '\n%s\n' "$PATH_LINE" >> "$PROFILE"
fi

echo "Installed oh-my-cli to $DEST"
echo "Start a new shell, then run: omc --help"
