#!/bin/bash
# Install or update Agent Usage without replacing a checkout or changing system tools.
set -euo pipefail
umask 077

if [ "$(uname -s)" != Darwin ]; then
  printf 'This installer is for macOS only.\n' >&2
  exit 1
fi

install_dir=${AGENTUSAGE_INSTALL_DIR:-"$HOME/Library/Application Support/AgentUsage"}
case "$install_dir" in
  /*) ;;
  *) install_dir="$PWD/$install_dir" ;;
esac
while [ "${install_dir%/}" != "$install_dir" ]; do install_dir=${install_dir%/}; done
if [ -z "$install_dir" ]; then printf 'Invalid installation directory.\n' >&2; exit 1; fi
parent_dir=$(dirname "$install_dir")
app_dir="$install_dir/app"
mkdir -p "$parent_dir"
if [ -L "$install_dir" ] || { [ -e "$install_dir" ] && {
  [ -e "$install_dir/.git" ] || [ -L "$app_dir" ] || [ -L "$app_dir/.runtime" ] ||
  [ -e "$app_dir/.git" ] || [ ! -f "$app_dir/scripts/manage.mjs" ] ||
  [ ! -f "$app_dir/package.json" ] || [ ! -d "$app_dir/.runtime" ];
}; }; then
  printf 'Installation directory already exists and is not a managed installation: %s\nExisting files were not changed.\n' "$install_dir" >&2
  exit 1
fi

lock="$install_dir.install-lock"
if ! mkdir "$lock"; then
  printf 'Another installation may be running. Lock: %s\n' "$lock" >&2
  exit 1
fi
staging=
cleanup() {
  if [ -n "$staging" ]; then rm -rf "$staging"; fi
  rmdir "$lock"
}
trap cleanup EXIT
staging=$(mktemp -d "$parent_dir/.agentusage-install-XXXXXX")

printf 'Downloading Agent Usage…\n'
curl -fL --connect-timeout 20 --speed-limit 1024 --speed-time 45 --retry 2 -o "$staging/source.tar.gz" 'https://codeload.github.com/jhosonjames11/agentusage/tar.gz/refs/heads/main'
mkdir "$staging/app"
tar -xzf "$staging/source.tar.gz" -C "$staging/app" --strip-components 1

# Use an existing compatible Node and npm when available. Otherwise install a
# verified, private Node runtime alongside the application.
node_ok=false
if command -v node >/dev/null 2>&1 && command -v npm >/dev/null 2>&1; then
  if node -e 'const [major,minor] = process.versions.node.split(".").map(Number); process.exit(major > 22 || (major === 22 && minor >= 12) ? 0 : 1)' >/dev/null 2>&1; then
    node_ok=true
    mkdir -p "$staging/app/.runtime"
    (cd "$(dirname "$(command -v node)")" && pwd -P) > "$staging/app/.runtime/node-path"
  fi
fi
if [ "$node_ok" = false ] && [ -x "$app_dir/.runtime/node/bin/node" ] && [ -x "$app_dir/.runtime/node/bin/npm" ] &&
  [ "$("$app_dir/.runtime/node/bin/node" -v)" = v24.22.3 ]; then
  mkdir -p "$staging/app/.runtime"
  cp -R "$app_dir/.runtime/node" "$staging/app/.runtime/node"
  export PATH="$staging/app/.runtime/node/bin:$PATH"
  node_ok=true
fi
if [ "$node_ok" = false ]; then
  mac_version=$(sw_vers -productVersion)
  IFS=. read -r mac_major mac_minor _ <<< "$mac_version"
  mac_minor=${mac_minor:-0}
  if [ "$mac_major" -lt 13 ] || { [ "$mac_major" -eq 13 ] && [ "$mac_minor" -lt 5 ]; }; then
    printf 'The bundled Node.js requires macOS 13.5 or later. Install a compatible Node.js 22.12+ and npm first.\n' >&2
    exit 1
  fi
  case "$(uname -m)" in
    arm64) arch=arm64; checksum=ff6e17d4874b76d272212b908cc020d6e815fba5a6c7eaaa06add725840307fd ;;
    x86_64) arch=x64; checksum=977614af0504c81045e7fd85596dbca0e5f951b96681516dadafedcca8c447f7 ;;
    *) printf 'Unsupported Mac architecture.\n' >&2; exit 1 ;;
  esac
  node_archive="node-v24.22.3-darwin-${arch}.tar.gz"
  printf 'Downloading a private Node.js runtime…\n'
  curl -fL --connect-timeout 20 --speed-limit 1024 --speed-time 45 --retry 2 -o "$staging/$node_archive" "https://nodejs.org/dist/v24.22.3/$node_archive"
  (cd "$staging" && printf '%s  %s\n' "$checksum" "$node_archive" | shasum -a 256 -c -)
  mkdir -p "$staging/app/.runtime/node"
  tar -xzf "$staging/$node_archive" -C "$staging/app/.runtime/node" --strip-components 1
  export PATH="$staging/app/.runtime/node/bin:$PATH"
fi

printf 'Installing dependencies and building…\n'
(cd "$staging/app" && npm ci --include=dev --no-audit --no-fund && npm run build)
# The helper ships with the downloaded version so existing launchers also
# receive fixes to the update and rollback procedure.
node "$staging/app/scripts/install-app.mjs" "$install_dir"
