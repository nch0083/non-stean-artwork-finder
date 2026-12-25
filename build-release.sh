#!/bin/sh
set -eu

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT_DIR"

PLUGIN_DIR_NAME="NonSteamArtworkFinder"
RELEASE_DIR="$ROOT_DIR/release"
STAGE_DIR="$RELEASE_DIR/$PLUGIN_DIR_NAME"
INSTALL_DIR="${HOME}/homebrew/plugins/$PLUGIN_DIR_NAME"
MODE="release"

usage() {
  cat <<USAGE
Usage: sh build-release.sh [option]

Options:
  --build-only   Build frontend only (dist/index.js)
  --install      Build, create release zip, and install to Decky plugin folder
  --clean        Remove node_modules, dist and release before building
  -h, --help     Show this help

Default:
  Build frontend and create release/NonSteamArtworkFinder-vX.Y.Z.zip
USAGE
}

for arg in "$@"; do
  case "$arg" in
    --build-only) MODE="build-only" ;;
    --install) MODE="install" ;;
    --clean) rm -rf node_modules dist release ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown option: $arg" >&2; usage; exit 1 ;;
  esac
done

echo "== NonSteam Artwork Finder build =="

install_local_node() {
  NODE_BASE="${HOME}/.local/share/nonsteam-artwork-finder-tools/node"
  NODE_BIN="${NODE_BASE}/bin"

  if [ -x "${NODE_BIN}/node" ]; then
    export PATH="${NODE_BIN}:$PATH"
    return 0
  fi

  case "$(uname -m)" in
    x86_64|amd64) NODE_ARCH="x64" ;;
    aarch64|arm64) NODE_ARCH="arm64" ;;
    *)
      echo "ERROR: Unsupported CPU architecture: $(uname -m)" >&2
      return 1
      ;;
  esac

  echo "Node.js not found; installing Node.js 22 LTS in user directory..."
  mkdir -p "$NODE_BASE"
  TMP_DIR="$(mktemp -d)"
  SHASUMS_URL="https://nodejs.org/dist/latest-v22.x/SHASUMS256.txt"

  if command -v curl >/dev/null 2>&1; then
    curl -fsSL "$SHASUMS_URL" -o "$TMP_DIR/SHASUMS256.txt"
  elif command -v wget >/dev/null 2>&1; then
    wget -qO "$TMP_DIR/SHASUMS256.txt" "$SHASUMS_URL"
  else
    echo "ERROR: curl or wget is required to download Node.js." >&2
    rm -rf "$TMP_DIR"
    return 1
  fi

  NODE_TARBALL="$(awk -v arch="$NODE_ARCH" '$2 ~ ("linux-" arch "\\.tar\\.xz$") {print $2; exit}' "$TMP_DIR/SHASUMS256.txt")"
  if [ -z "$NODE_TARBALL" ]; then
    echo "ERROR: Could not determine Node.js download filename." >&2
    rm -rf "$TMP_DIR"
    return 1
  fi

  NODE_URL="https://nodejs.org/dist/latest-v22.x/${NODE_TARBALL}"
  echo "Downloading: $NODE_TARBALL"
  if command -v curl >/dev/null 2>&1; then
    curl -fL "$NODE_URL" -o "$TMP_DIR/$NODE_TARBALL"
  else
    wget -O "$TMP_DIR/$NODE_TARBALL" "$NODE_URL"
  fi

  rm -rf "$NODE_BASE"
  mkdir -p "$NODE_BASE"
  if ! tar -xJf "$TMP_DIR/$NODE_TARBALL" -C "$NODE_BASE" --strip-components=1; then
    echo "ERROR: Failed to extract Node.js archive. Ensure tar has xz support." >&2
    rm -rf "$TMP_DIR" "$NODE_BASE"
    return 1
  fi

  rm -rf "$TMP_DIR"
  export PATH="${NODE_BIN}:$PATH"
}

if ! command -v node >/dev/null 2>&1; then
  install_local_node
fi

NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]")"
if [ "$NODE_MAJOR" -lt 18 ]; then
  echo "Existing Node.js is too old ($(node -v)); installing local Node.js 22 LTS..."
  install_local_node
fi

VERSION="$(node -p "require('./package.json').version")"
echo "Syncing version: $VERSION"
printf 'export const APP_VERSION = "%s";\n' "$VERSION" > src/version.ts
if command -v python3 >/dev/null 2>&1; then
  python3 - "$ROOT_DIR" "$VERSION" <<'PY_SYNC'
import json, re, sys
from pathlib import Path
root = Path(sys.argv[1])
version = sys.argv[2]
plugin = root / "plugin.json"
data = json.loads(plugin.read_text())
data["version"] = version
plugin.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")
main = root / "main.py"
text = main.read_text()
text = re.sub(r"NonSteam Artwork Finder v[0-9.]+ loaded", f"NonSteam Artwork Finder v{version} loaded", text)
main.write_text(text)
PY_SYNC
else
  echo "WARNING: python3 not found; plugin.json/main.py version metadata was not synchronized." >&2
fi

PNPM_CMD=""
if command -v pnpm >/dev/null 2>&1; then
  PNPM_CMD="$(command -v pnpm)"
elif command -v corepack >/dev/null 2>&1; then
  echo "pnpm not found; enabling pnpm 9 with corepack..."
  corepack prepare pnpm@9 --activate >/dev/null 2>&1 || true
  if command -v pnpm >/dev/null 2>&1; then
    PNPM_CMD="$(command -v pnpm)"
  fi
fi

if [ -z "$PNPM_CMD" ]; then
  echo "pnpm not found; installing pnpm 9 in user directory..."
  TOOL_DIR="${HOME}/.local/share/nonsteam-artwork-finder-tools"
  mkdir -p "$TOOL_DIR"
  npm install --prefix "$TOOL_DIR" pnpm@9
  PNPM_CMD="$TOOL_DIR/node_modules/.bin/pnpm"
fi

echo "Node: $(node -v)"
echo "pnpm: $($PNPM_CMD --version)"

if [ -f pnpm-lock.yaml ]; then
  echo "Installing dependencies from lockfile..."
  "$PNPM_CMD" install --frozen-lockfile
else
  echo "Installing dependencies..."
  "$PNPM_CMD" install
fi

echo "Building frontend..."
"$PNPM_CMD" run build

if [ ! -f dist/index.js ]; then
  echo "ERROR: Build finished without dist/index.js" >&2
  exit 1
fi

echo "Build OK: dist/index.js"

if [ "$MODE" = "build-only" ]; then
  echo "Done (build only)."
  exit 0
fi

ZIP_NAME="${PLUGIN_DIR_NAME}-v${VERSION}.zip"
ZIP_PATH="$RELEASE_DIR/$ZIP_NAME"

rm -rf "$STAGE_DIR"
mkdir -p "$STAGE_DIR"

cp -R dist "$STAGE_DIR/"
cp package.json plugin.json main.py README.md "$STAGE_DIR/"
[ -f LICENSE ] && cp LICENSE "$STAGE_DIR/"
[ -f LICENSE.md ] && cp LICENSE.md "$STAGE_DIR/"

rm -f "$ZIP_PATH"
mkdir -p "$RELEASE_DIR"

if command -v zip >/dev/null 2>&1; then
  (
    cd "$RELEASE_DIR"
    zip -qr "$ZIP_NAME" "$PLUGIN_DIR_NAME"
  )
elif command -v python3 >/dev/null 2>&1; then
  python3 - "$RELEASE_DIR" "$PLUGIN_DIR_NAME" "$ZIP_PATH" <<'PY'
import os, sys, zipfile
release_dir, plugin_dir, zip_path = sys.argv[1:]
root = os.path.join(release_dir, plugin_dir)
with zipfile.ZipFile(zip_path, 'w', zipfile.ZIP_DEFLATED) as z:
    for base, _, files in os.walk(root):
        for name in files:
            path = os.path.join(base, name)
            arc = os.path.relpath(path, release_dir)
            z.write(path, arc)
PY
else
  echo "ERROR: zip or python3 is required to create release archive." >&2
  exit 1
fi

cp "$ZIP_PATH" "$RELEASE_DIR/${PLUGIN_DIR_NAME}.zip"
echo "Release ZIP: $ZIP_PATH"
echo "Stable ZIP:  $RELEASE_DIR/${PLUGIN_DIR_NAME}.zip"

if [ "$MODE" = "install" ]; then
  echo "Installing to: $INSTALL_DIR"
  mkdir -p "$(dirname "$INSTALL_DIR")"
  rm -rf "$INSTALL_DIR"
  cp -R "$STAGE_DIR" "$INSTALL_DIR"
  echo "Installed. Reload the plugin or restart Decky Loader if it is already running."
fi

echo "Done."
