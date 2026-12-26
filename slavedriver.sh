#!/usr/bin/env bash
# Start SlaveDriver in the background (Linux). Make executable: chmod +x slavedriver.sh
cd "$(dirname "$(readlink -f "$0")")" || exit 1
# Install the packages on the first start, and again after a git pull that changed them.
node scripts/ensure-install.mjs || exit 1
# Rebuild from src/ every start (takes well under a second) so a git pull is always picked up.
node scripts/build.mjs || exit 1
unset ELECTRON_RUN_AS_NODE
# The window placer needs X11 (XWayland in a Wayland session). Electron 38 and later use Wayland by default.
nohup node_modules/electron/dist/electron --ozone-platform=x11 . "$@" >/dev/null 2>&1 &
