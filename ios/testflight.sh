#!/bin/zsh
# Archive, sign and upload a build to TestFlight, headless, from the mini.
#
# One-time setup (see README.md): put the App Store Connect API key details in ios/asc.env:
#   ASC_KEY_ID=ABC123DEFG        (key role Admin, or App Manager with cloud-managed distribution certificate access)
#   ASC_ISSUER_ID=xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx
#   ASC_KEY_PATH=~/.appstoreconnect/private_keys/AuthKey_ABC123DEFG.p8
# Both asc.env and *.p8 are gitignored.
#
#   ./testflight.sh            your own build: opens on COMPANION_HOST from Signing.xcconfig
#   ./testflight.sh --store    the App Store build: no computer built in, so it opens on pairing and the demo
#   --check                    with either: archive and sign, upload nothing
set -euo pipefail
cd "$(dirname "$0")"
STORE=0; DEST=upload
for arg in "$@"; do case "$arg" in
  --store) STORE=1 ;;
  --check) DEST=export ;;
  *) echo "usage: $0 [--store] [--check]"; exit 2 ;;
esac; done

[[ -f asc.env ]] || { echo "ios/asc.env missing (ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_PATH)"; exit 1 }
source asc.env
: "${ASC_KEY_ID:?}" "${ASC_ISSUER_ID:?}" "${ASC_KEY_PATH:?}"
[[ -f "$ASC_KEY_PATH" ]] || { echo "API key not found at $ASC_KEY_PATH"; exit 1 }

TEAM_ID=$(sed -n 's/^DEVELOPMENT_TEAM *= *//p' Signing.xcconfig | tr -d '[:space:]')
[[ -n "$TEAM_ID" ]] || { echo "DEVELOPMENT_TEAM missing in Signing.xcconfig"; exit 1 }
PREFIX=$(sed -n 's/^BUNDLE_PREFIX *= *//p' Signing.xcconfig | tr -d '[:space:]')
[[ -n "$PREFIX" ]] || { echo "BUNDLE_PREFIX missing in Signing.xcconfig"; exit 1 }
SETTINGS=()
if (( STORE )); then
  HUB=$(sed -n 's/^COMPANION_HUB *= *//p' Signing.xcconfig | tr -d '[:space:]')
  [[ -n "$HUB" ]] || { echo "COMPANION_HUB missing in Signing.xcconfig: without it the App Store build has nothing to show"; exit 1 }
  SETTINGS=(COMPANION_HOST=)      # your own address must not ship to everyone
fi

# Build number must increase on every upload; a timestamp does that without editing files.
BUILD_NUMBER=${BUILD_NUMBER:-$(date +%Y%m%d%H%M)}
OUT=${OUT:-build/testflight}
rm -rf "$OUT"; mkdir -p "$OUT"

AUTH=(-allowProvisioningUpdates -authenticationKeyPath "$ASC_KEY_PATH" -authenticationKeyID "$ASC_KEY_ID" -authenticationKeyIssuerID "$ASC_ISSUER_ID")

./generate.sh      # always: new files and settings in project.yml count

# Archive unsigned, then let the export step sign with the cloud-managed Apple Distribution
# certificate. This avoids needing an Apple Development certificate in the mini's keychain.
echo "==> Archiving build $BUILD_NUMBER"
xcodebuild -project Companion.xcodeproj -scheme Companion -configuration Release \
  -destination 'generic/platform=iOS' -archivePath "$OUT/Companion.xcarchive" \
  CURRENT_PROJECT_VERSION="$BUILD_NUMBER" CODE_SIGNING_ALLOWED=NO "${SETTINGS[@]}" archive | grep -E "error:|warning: .*\.swift|ARCHIVE" || true
[[ -d "$OUT/Companion.xcarchive" ]] || { echo "archive failed"; exit 1 }

# An unsigned archive carries no entitlements, and export signs with whatever the archive has. Without the shared keychain
# group the app cannot save its pairing, so sign ad hoc with them first (the widget, then the app around it).
APP="$OUT/Companion.xcarchive/Products/Applications/Companion.app"
for pair in "Widget/CompanionWidget.entitlements|$APP/PlugIns/CompanionWidget.appex" "Companion/Companion.entitlements|$APP"; do
  sed -e "s/\$(DEVELOPMENT_TEAM)/$TEAM_ID/g" -e "s/\$(BUNDLE_PREFIX)/$PREFIX/g" "${pair%%|*}" > "$OUT/entitlements.plist"
  codesign --force --sign - --entitlements "$OUT/entitlements.plist" "${pair##*|}"
done
if (( STORE )); then
  BUILT=$(/usr/libexec/PlistBuddy -c "Print :CompanionHost" "$APP/Info.plist")
  [[ -z "$BUILT" ]] || { echo "the App Store build still has a computer built in: $BUILT"; exit 1 }
fi

cat > "$OUT/ExportOptions.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>method</key><string>app-store-connect</string>
  <key>destination</key><string>$DEST</string>
  <key>signingStyle</key><string>automatic</string>
  <key>teamID</key><string>$TEAM_ID</string>
  <key>uploadSymbols</key><true/>
  <key>manageAppVersionAndBuildNumber</key><false/>
</dict></plist>
PLIST

if [[ $DEST == upload ]]; then echo "==> Uploading to App Store Connect"; else echo "==> Signing (nothing is uploaded)"; fi
xcodebuild -exportArchive -archivePath "$OUT/Companion.xcarchive" \
  -exportOptionsPlist "$OUT/ExportOptions.plist" -exportPath "$OUT/export" "${AUTH[@]}" > "$OUT/export.log" 2>&1 \
  || { grep -E "error:|EXPORT" "$OUT/export.log" || tail -20 "$OUT/export.log"; echo "==> Failed. Full log: ios/$OUT/export.log"; exit 1 }
if [[ $DEST == upload ]]; then echo "==> Done. Build $BUILD_NUMBER is processing; it shows up in TestFlight in 10-30 minutes."
else echo "==> Signed: ios/$OUT/export. Run without --check to upload."; fi
