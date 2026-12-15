#!/bin/zsh
# Archive, sign and upload a build to TestFlight, headless, from the mini.
#
# One-time setup (see README.md): put the App Store Connect API key details in ios/asc.env:
#   ASC_KEY_ID=ABC123DEFG        (key role Admin, or App Manager with cloud-managed distribution certificate access)
#   ASC_ISSUER_ID=xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx
#   ASC_KEY_PATH=~/.appstoreconnect/private_keys/AuthKey_ABC123DEFG.p8
# Both asc.env and *.p8 are gitignored.
set -euo pipefail
cd "$(dirname "$0")"

[[ -f asc.env ]] || { echo "ios/asc.env missing (ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_PATH)"; exit 1 }
source asc.env
: "${ASC_KEY_ID:?}" "${ASC_ISSUER_ID:?}" "${ASC_KEY_PATH:?}"
[[ -f "$ASC_KEY_PATH" ]] || { echo "API key not found at $ASC_KEY_PATH"; exit 1 }

TEAM_ID=$(sed -n 's/^DEVELOPMENT_TEAM *= *//p' Signing.xcconfig | tr -d '[:space:]')
[[ -n "$TEAM_ID" ]] || { echo "DEVELOPMENT_TEAM missing in Signing.xcconfig"; exit 1 }

# Build number must increase on every upload; a timestamp does that without editing files.
BUILD_NUMBER=${BUILD_NUMBER:-$(date +%Y%m%d%H%M)}
OUT=${OUT:-build/testflight}
rm -rf "$OUT"; mkdir -p "$OUT"

AUTH=(-allowProvisioningUpdates -authenticationKeyPath "$ASC_KEY_PATH" -authenticationKeyID "$ASC_KEY_ID" -authenticationKeyIssuerID "$ASC_ISSUER_ID")

[[ -d Companion.xcodeproj ]] || ./generate.sh

# Archive unsigned, then let the export step sign with the cloud-managed Apple Distribution
# certificate. This avoids needing an Apple Development certificate in the mini's keychain.
echo "==> Archiving build $BUILD_NUMBER"
xcodebuild -project Companion.xcodeproj -scheme Companion -configuration Release \
  -destination 'generic/platform=iOS' -archivePath "$OUT/Companion.xcarchive" \
  CURRENT_PROJECT_VERSION="$BUILD_NUMBER" CODE_SIGNING_ALLOWED=NO archive | grep -E "error:|warning: .*\.swift|ARCHIVE" || true
[[ -d "$OUT/Companion.xcarchive" ]] || { echo "archive failed"; exit 1 }

cat > "$OUT/ExportOptions.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>method</key><string>app-store-connect</string>
  <key>destination</key><string>upload</string>
  <key>signingStyle</key><string>automatic</string>
  <key>teamID</key><string>$TEAM_ID</string>
  <key>uploadSymbols</key><true/>
  <key>manageAppVersionAndBuildNumber</key><false/>
</dict></plist>
PLIST

echo "==> Uploading to App Store Connect"
xcodebuild -exportArchive -archivePath "$OUT/Companion.xcarchive" \
  -exportOptionsPlist "$OUT/ExportOptions.plist" -exportPath "$OUT/export" "${AUTH[@]}" \
  | grep -E "error:|Upload|EXPORT|succeeded|failed" || true
echo "==> Done. Build $BUILD_NUMBER is processing; it shows up in TestFlight in 10-30 minutes."
