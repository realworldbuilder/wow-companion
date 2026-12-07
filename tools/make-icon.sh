#!/bin/sh
# Draws app/apple-touch-icon.png (180x180) from app/icon.html with headless Chrome.
cd "$(dirname "$0")/.." || exit 1
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --disable-gpu --hide-scrollbars \
  --screenshot="$PWD/app/apple-touch-icon.png" --window-size=180,180 "file://$PWD/app/icon.html" 2>/dev/null
ls -la app/apple-touch-icon.png
