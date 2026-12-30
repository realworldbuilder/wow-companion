#!/bin/zsh
# Installs Companion on a paired iPhone. Runs on a Mac with Xcode, from the
# ios/ folder. Double-click it or `open` it (so it runs in the desktop session,
# where the login keychain can sign).
#
# Prebuilt only:
#   prebuilt  when build/prebuilt/Companion.app and
#             build/prebuilt/embedded.mobileprovision exist (put there by
#             ship.sh from another Mac): re-signs that app with the Apple
#             Development identity named in the profile, then installs it.
#             Needs no iOS platform on this Mac.
#
# Output goes to the terminal and to ../install.log; the last line there is
# INSTALL_RESULT=ok or INSTALL_RESULT=fail: <reason>. Never waits for input.
# Set COMPANION_DEVICE to a device identifier to pick a phone yourself.
cd "$(dirname "$0")" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
LOG="../install.log"
: > "$LOG"
exec > >(tee -a "$LOG") 2>&1 < /dev/null

PREBUILT="build/prebuilt"

finish() {  # finish ok | finish fail "reason"
  sleep 1   # let tee flush before the result line goes in
  if [[ "$1" == ok ]]; then echo "INSTALL_RESULT=ok" >> "$LOG"
  else echo "INSTALL_RESULT=fail: $2" >> "$LOG"; echo "FAILED: $2"; fi
  exit $([[ "$1" == ok ]] && echo 0 || echo 1)
}

# Reads `devicectl list devices` on stdin; prints the identifier of the first
# iPhone that is "available (paired)" or "connected".
pick_device() {
  awk '/iPhone/ && (/available \(paired\)/ || / connected /) {
         for (i = 1; i <= NF; i++) if ($i ~ /^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}$/) { print $i; exit }
       }'
}

# Test hook: `./install.command --detect-only` prints the device name, not the build.
if [[ "$1" == "--detect-only" ]]; then
  xcrun devicectl list devices 2>&1 | pick_device
  exit 0
fi

echo "== Companion install, $(date) =="

if [[ -d "$PREBUILT/Companion.app" && -f "$PREBUILT/embedded.mobileprovision" ]]; then
  # ---------------------------------------------------------------- prebuilt
  echo "== mode: prebuilt (re-sign) =="
  APP="build/signed/Companion.app"
  WORK="build/signwork"
  rm -rf build/signed "$WORK"; mkdir -p build/signed "$WORK"
  ditto "$PREBUILT/Companion.app" "$APP" || finish fail "could not copy the prebuilt app"
  PROFILE_PLIST="$WORK/profile.plist"
  security cms -D -i "$PREBUILT/embedded.mobileprovision" > "$PROFILE_PLIST" 2>/dev/null \
    || finish fail "could not decode embedded.mobileprovision"
  cp "$PREBUILT/embedded.mobileprovision" "$APP/embedded.mobileprovision"

  BUNDLE_ID=$(/usr/libexec/PlistBuddy -c "Print :CFBundleIdentifier" "$APP/Info.plist") \
    || finish fail "no CFBundleIdentifier in the app"

  # Entitlements from the profile, with a wildcard app id narrowed to one bundle.
  entfor() {  # entfor <bundle id> <out plist>
  /usr/bin/python3 - "$PROFILE_PLIST" "$1" "$2" <<'PY'

import plistlib, sys, datetime
prof = plistlib.load(open(sys.argv[1], "rb"))
bundle = sys.argv[2]
pe = prof["Entitlements"]
team = pe["com.apple.developer.team-identifier"]
exp = prof["ExpirationDate"]
if exp.replace(tzinfo=None) < datetime.datetime.utcnow():
    sys.exit("profile expired")
appid = pe["application-identifier"]
want = f"{team}.{bundle}"
if appid != want and not (appid.endswith("*") and want.startswith(appid[:-1])):
    sys.exit(f"profile app id {appid} does not cover {bundle}")
ent = {
    "application-identifier": want,
    "com.apple.developer.team-identifier": team,
    "get-task-allow": bool(pe.get("get-task-allow", False)),
    "keychain-access-groups": [want.removesuffix(".widget")],
}
plistlib.dump(ent, open(sys.argv[3], "wb"))
PY
  }
  ENT="$WORK/entitlements.plist"
  entfor "$BUNDLE_ID" "$ENT" || finish fail "could not derive entitlements from the profile"
  echo "entitlements:"; plutil -p "$ENT"

  # The Apple Development identity whose certificate is in the profile.
  IDENTITY=$(/usr/bin/python3 - "$PROFILE_PLIST" <<'PY'
import plistlib, sys, hashlib, subprocess, re
prof = plistlib.load(open(sys.argv[1], "rb"))
inprof = {hashlib.sha1(c).hexdigest().upper() for c in prof.get("DeveloperCertificates", [])}
out = subprocess.run(["security", "find-identity", "-v", "-p", "codesigning"],
                     capture_output=True, text=True).stdout
for m in re.finditer(r'\)\s+([0-9A-F]{40})\s+"([^"]+)"', out):
    if m.group(1) in inprof and m.group(2).startswith("Apple Development"):
        print(m.group(1)); break
PY
)
  [[ -n "$IDENTITY" ]] || finish fail "no Apple Development identity in this keychain matches the profile"
  echo "identity: $IDENTITY"

  echo "== codesign =="
  sign() {  # sign <path> [extra args]; fails if codesign hangs > 90 s (keychain prompt)
    local target="$1"; shift
    codesign -f -s "$IDENTITY" --timestamp=none --generate-entitlement-der "$@" "$target" &
    local pid=$! t=0
    while kill -0 $pid 2>/dev/null; do
      sleep 1; (( ++t > 90 )) && { kill $pid; finish fail "codesign hung for 90 s: a keychain prompt is probably waiting on this Mac's screen (click Always Allow)"; }
    done
    wait $pid
  }
  # The widget extension: its own dylibs, its own profile copy, entitlements for its own bundle id.
  for ext in "$APP"/PlugIns/*.appex(N); do
    for lib in "$ext"/*.dylib(N); do
      sign "$lib" || finish fail "codesign failed on ${lib:t}"
    done
    cp "$PREBUILT/embedded.mobileprovision" "$ext/embedded.mobileprovision"
    EXT_ID=$(/usr/libexec/PlistBuddy -c "Print :CFBundleIdentifier" "$ext/Info.plist") || finish fail "no bundle id in ${ext:t}"
    entfor "$EXT_ID" "$WORK/${ext:t}.plist" || finish fail "could not derive entitlements for ${ext:t}"
    sign "$ext" --entitlements "$WORK/${ext:t}.plist" || finish fail "codesign failed on ${ext:t} (errSecInternalComponent means the keychain is locked)"
  done
  for lib in "$APP"/*.dylib(N) "$APP"/Frameworks/*(N); do
    sign "$lib" || finish fail "codesign failed on ${lib:t} (see log; errSecInternalComponent means the keychain is locked)"
  done
  sign "$APP" --entitlements "$ENT" || finish fail "codesign failed (see log; errSecInternalComponent means the keychain is locked)"
  codesign -dv --verbose=2 "$APP" 2>&1 | grep -E "^(Identifier|Authority|TeamIdentifier|Signed Time|Format)"
  codesign --verify --deep --strict "$APP" || finish fail "codesign verify failed"
  echo "signed ok"
else
  finish fail "no prebuilt app: run ship.sh on the mini"
fi

echo "== device =="
DEVICE="${COMPANION_DEVICE:-}"
if [[ -z "$DEVICE" ]]; then
  DEVICE=$(xcrun devicectl list devices 2>&1 | pick_device)
fi
[[ -n "$DEVICE" ]] || finish fail "no iPhone available: unlock the iPhone and keep it on the same Wi-Fi"
echo "using device $DEVICE"

echo "== install =="
ok=0
for try in {1..16}; do   # about 5 minutes, for a phone that is locked when this starts
  if xcrun devicectl device install app --device "$DEVICE" "$APP"; then ok=1; break; fi
  echo "install attempt $try failed (phone locked?); retrying in 15 s"
  sleep 15
done
(( ok )) || finish fail "install failed: unlock the iPhone and keep it on the same Wi-Fi"

echo "== launch =="
if ! xcrun devicectl device process launch --device "$DEVICE" "$BUNDLE_ID"; then
  echo "Installed, but launch failed (phone locked?). Open Companion on the phone yourself."
  echo "If iOS says the developer is untrusted: Settings > General > VPN & Device Management."
fi

finish ok
