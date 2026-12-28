#!/usr/bin/env sh
set -eu

REPO="wosledon/oh-my-cli"
VERSION="${1:-}"
VERSION="${VERSION#v}"

case "$(uname -s)" in
  Linux|Darwin) ;;
  *) echo "This installer supports Linux and macOS. Use install.ps1 on Windows." >&2; exit 1 ;;
esac

case "$(uname -m)" in
  x86_64|amd64) ARCH="x64" ;;
  aarch64|arm64) ARCH="arm64" ;;
  *) echo "Unsupported architecture: $(uname -m)" >&2; exit 1 ;;
esac

PLATFORM="linux"
[ "$(uname -s)" = "Darwin" ] && PLATFORM="macos"
ASSET="omc-$PLATFORM-$ARCH.tar.gz"
if [ -n "${OMC_RELEASE_BASE_URL:-}" ]; then
  BASE="$OMC_RELEASE_BASE_URL"
elif [ -n "$VERSION" ]; then
  BASE="https://github.com/$REPO/releases/download/v$VERSION"
else
  BASE="https://github.com/$REPO/releases/latest/download"
fi
TMP_DIR=$(mktemp -d)
trap 'rm -rf "$TMP_DIR"' EXIT
cd "$TMP_DIR"

curl -fsSL -H "User-Agent: oh-my-cli-installer" "$BASE/$ASSET" -o "$ASSET"
curl -fsSL -H "User-Agent: oh-my-cli-installer" "$BASE/SHA256SUMS" -o SHA256SUMS
EXPECTED=$(awk -v asset="$ASSET" '$2 == asset || $2 == "./" asset { print $1 }' SHA256SUMS)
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
if [ "${OH_MY_CLI_VERIFY_ATTESTATION:-0}" = "1" ]; then
  if ! command -v gh >/dev/null 2>&1; then
    echo "GitHub CLI (gh) is required for attestation verification." >&2
    exit 1
  fi
  gh attestation verify "$ASSET" --repo "$REPO"
fi

mkdir extracted
tar -xzf "$ASSET" -C extracted
BIN=$(find extracted -type f -name 'omc-*' | head -n 1)
if [ -z "$BIN" ]; then
  echo "An omc executable was not found in the release archive." >&2
  exit 1
fi

DEST="${OMC_INSTALL_DIR:-${XDG_BIN_HOME:-$HOME/.local/bin}}"
mkdir -p "$DEST"
TEMP_BIN="$DEST/.omc.tmp.$$"
install -m 0755 "$BIN" "$TEMP_BIN"
mv -f "$TEMP_BIN" "$DEST/omc"

if [ "${OMC_NO_MODIFY_PATH:-0}" = "1" ]; then
  echo "Installed oh-my-cli to $DEST"
  echo "PATH was not modified."
  exit 0
fi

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
