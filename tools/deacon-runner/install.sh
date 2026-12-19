#!/bin/bash
# Installs the runner's dependencies and starts it every 15 minutes (launchd).
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
NODE="$(command -v node)" || { echo "Install Node.js first (nodejs.org)."; exit 1; }
cd "$DIR"
npm install --no-audit --no-fund
[ -f courses.env ] || { cp courses.env.example courses.env; echo "Made courses.env: fill it in."; }
chmod 600 courses.env
mkdir -p "$HOME/.spectre-deacon" "$HOME/Library/LaunchAgents"
PLIST="$HOME/Library/LaunchAgents/com.spectre.deacon-runner.plist"
sed -e "s#__NODE__#$NODE#" -e "s#__DIR__#$DIR#g" -e "s#__HOME__#$HOME#g" \
  com.spectre.deacon-runner.plist > "$PLIST"
launchctl bootout "gui/$(id -u)" "$PLIST" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "Runner installed: it checks every 15 minutes. Log: ~/.spectre-deacon/runner.log"
echo "To stop it: launchctl bootout gui/$(id -u) $PLIST"
