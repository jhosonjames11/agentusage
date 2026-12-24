#!/bin/bash
set -eu
root=$(cd "$(dirname "$0")" && pwd -P)
if [ -f "$root/.runtime/install-port" ] && [ "$(basename "$root")" = app ]; then
  export AGENTUSAGE_INSTALL_DIR="${root%/app}"
fi
# Leave the app directory before the installer swaps it out.
cd "$HOME"
exec /bin/bash "$root/scripts/install-macos.sh"
