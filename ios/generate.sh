#!/bin/zsh
# Make Companion.xcodeproj from project.yml (brew install xcodegen).
set -euo pipefail
cd "$(dirname "$0")"
[[ -f Signing.xcconfig ]] || { cp Signing.xcconfig.example Signing.xcconfig; echo "Wrote Signing.xcconfig: put your Team ID and the address of your computer in it."; }
xcodegen generate --quiet
