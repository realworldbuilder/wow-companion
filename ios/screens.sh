#!/bin/bash
# Use the app on a simulator (ios/UITests): every tab scrolled, typed in and come back to, with a picture of each step.
# Fails when the bar at the top moves. ./screens.sh [out] [testForever|testRetail]. CI runs it, so nobody needs a simulator to see the native screens.
set -euo pipefail
cd "$(dirname "$0")"
out="${1:-/tmp/altstar-screens}"; mkdir -p "$out"
phone=$(xcrun simctl list devices available | grep -E '^ +iPhone' | grep -E 'Pro \(' | head -1 | grep -oE '[0-9A-F-]{36}')
node UITests/serve.mjs .. 4557 & web=$!
trap 'kill $web' EXIT
only=${2:+-only-testing:CompanionUITests/Screens/$2}
TEST_RUNNER_SCREENS_OUT="$out" xcodebuild test -project Companion.xcodeproj -scheme Companion -destination "id=$phone" \
  -derivedDataPath /tmp/altstar-dd CODE_SIGNING_ALLOWED=NO $only -parallel-testing-enabled NO -quiet
