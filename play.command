#!/bin/zsh
# Double-click to play Marea. Opens the Mac app; without it, plays in the browser from this computer.
cd "$(dirname "$0")" || exit 1
if [[ -d Marea.app ]]; then open Marea.app; exit; fi
PORT=8321
while lsof -iTCP:$PORT -sTCP:LISTEN >/dev/null 2>&1; do PORT=$((PORT+1)); done
(sleep 1; open "http://127.0.0.1:$PORT/index.html") &
echo "Marea is running at http://127.0.0.1:$PORT  (close this window to stop)"
python3 -m http.server $PORT --bind 127.0.0.1 >/dev/null 2>&1
