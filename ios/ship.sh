#!/bin/zsh
# Builds Companion unsigned on this Mac, sends it to a Mac that can sign
# (has an Apple Development identity and the paired iPhone), and installs it
# there by starting install.command in that Mac's desktop session.
#
#   ./ship.sh <ssh-host>          or   COMPANION_MAC=<ssh-host> ./ship.sh
#
# Needs a development provisioning profile that covers the app, the phone and
# the identity at build/prebuilt/embedded.mobileprovision (gitignored), or a
# path to one in COMPANION_PROFILE.
# Destination on the other Mac: ~/companion-build/ios (log: ~/suite-build/install.log).
set -e
cd "$(dirname "$0")"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
HOST="${1:-${COMPANION_MAC:-}}"
[[ -n "$HOST" ]] || { echo "usage: $0 <ssh-host>  (or set COMPANION_MAC)"; exit 2; }
DEST="companion-build"

mkdir -p build/prebuilt
if [[ -n "${COMPANION_PROFILE:-}" ]]; then
  cp "$COMPANION_PROFILE" build/prebuilt/embedded.mobileprovision
fi
[[ -f build/prebuilt/embedded.mobileprovision ]] || { echo "no profile at build/prebuilt/embedded.mobileprovision (set COMPANION_PROFILE)"; exit 2; }

echo "== build (unsigned) =="
./generate.sh
xcodebuild -project Companion.xcodeproj -scheme Companion -configuration Debug \
  -destination 'generic/platform=iOS' -derivedDataPath build/dd \
  CODE_SIGNING_ALLOWED=NO build > build/unsigned.log 2>&1 \
  || { grep -E "error:" build/unsigned.log | sort -u | head -20; echo "build failed (build/unsigned.log)"; exit 1; }
rm -rf build/prebuilt/Companion.app
ditto build/dd/Build/Products/Debug-iphoneos/Companion.app build/prebuilt/Companion.app
echo "build ok"

echo "== send to $HOST =="
ssh "$HOST" "mkdir -p ~/$DEST/ios && rm -f ~/$DEST/install.log"
rsync -a --delete --exclude build/dd --exclude build/dev --exclude build/sim --exclude build/check --exclude build/testflight --exclude build/signed --exclude build/signwork --exclude asc.env --exclude '*.p8' \
  --exclude '*.xcodeproj' ./ "$HOST:$DEST/ios/"

echo "== install on $HOST (desktop session) =="
ssh "$HOST" "chmod +x ~/$DEST/ios/install.command && open ~/$DEST/ios/install.command"
for i in {1..200}; do   # up to 10 minutes
  sleep 3
  RESULT=$(ssh "$HOST" "grep '^INSTALL_RESULT=' ~/$DEST/install.log 2>/dev/null | tail -1" || true)
  [[ -n "$RESULT" ]] && break
done
ssh "$HOST" "tail -25 ~/$DEST/install.log" || true
echo "${RESULT:-INSTALL_RESULT=fail: no result line after 10 minutes}"
[[ "$RESULT" == "INSTALL_RESULT=ok" ]]
