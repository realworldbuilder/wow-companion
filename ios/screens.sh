#!/bin/bash
# Build the app for a simulator, open each tab on the demo character and save a picture of it: ./screens.sh [out] [tabs…]
# CI runs it on every pull request (the "screens" download), so nobody needs a simulator to see the native screens.
set -euo pipefail
cd "$(dirname "$0")"
out="${1:-/tmp/altstar-screens}"; shift || true
tabs=("$@"); [ ${#tabs[@]} -gt 0 ] || tabs=(path character build keys guide journal)
mkdir -p "$out"
xcodebuild -project Companion.xcodeproj -scheme Companion -configuration Debug -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath /tmp/altstar-dd CODE_SIGNING_ALLOWED=NO -quiet build
app=$(find /tmp/altstar-dd/Build/Products/Debug-iphonesimulator -maxdepth 1 -name '*.app' | head -1)
id=$(/usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' "$app/Info.plist")
phone=$(xcrun simctl list devices available | grep -E '^ +iPhone' | grep -E 'Pro \(' | head -1 | grep -oE '[0-9A-F-]{36}')
xcrun simctl boot "$phone" 2>/dev/null || true
xcrun simctl bootstatus "$phone" >/dev/null
python3 -m http.server 4557 -d "${SCREENS_SITE:-../site/demo}" >/dev/null 2>&1 & web=$!
trap 'kill $web' EXIT
xcrun simctl install "$phone" "$app"
for t in "${tabs[@]}"; do
  xcrun simctl launch --terminate-running-process "$phone" "$id" -companionHost 127.0.0.1:4557 -tab "$t" >/dev/null
  sleep "${SCREENS_WAIT:-9}"
  xcrun simctl io "$phone" screenshot "$out/$t.png" >/dev/null 2>&1
done
ls -l "$out"
