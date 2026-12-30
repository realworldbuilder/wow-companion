# Companion for iPhone

A native shell for the WoW Companion server: your character on a home page, the full companion (Build, Keys, Guide,
Journal, Path) in a second tab, and **widgets** for the Home Screen, Lock Screen and StandBy that keep your character,
level, XP and zone in view all day.

- `cp Signing.xcconfig.example Signing.xcconfig`, fill in your Team ID, the address of the computer running the
  companion (`COMPANION_HOST`, host:port) and a bundle prefix. Then `./generate.sh` (needs `brew install xcodegen`)
  and open `Companion.xcodeproj`, or ship headless with `./testflight.sh`.
- `testflight.sh` needs `asc.env` (ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_PATH of an Admin App Store Connect API key) and an
  App Store Connect app record for `<prefix>.wowcompanion`. It archives unsigned and signs at export with the
  cloud-managed distribution certificate. `./testflight.sh --check` does all of that except the upload.
- Widgets refresh about every 15 minutes and whenever the app opens; long-press a widget → Edit Widget to follow a
  different character. They keep the last good read when the computer is out of reach.
- Debug builds launched with `-widgetShots` render every widget size to `Documents/shots/` for checking the look.
