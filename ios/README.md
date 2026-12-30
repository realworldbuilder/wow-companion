# altstar for iPhone

A native shell for the altstar server: your character on a native page, every other tab (Path or Week, Build, Armory,
Guide, Journal) as the web app, and **widgets** for the Home Screen, Lock Screen and StandBy that keep your character,
level, XP and zone in view all day.

- `cp Signing.xcconfig.example Signing.xcconfig`, fill in your Team ID, the address of the computer running
  altstar (`COMPANION_HOST`, host:port) and a bundle prefix. Then `./generate.sh` (needs `brew install xcodegen`)
  and open `Companion.xcodeproj`, or ship headless with `./testflight.sh`.
- `testflight.sh` needs `asc.env` (ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_PATH of an Admin App Store Connect API key) and an
  App Store Connect app record for `<prefix>.altstar`. It archives unsigned and signs at export with the
  cloud-managed distribution certificate. `./testflight.sh --check` does all of that except the upload.
- **Connecting.** With `COMPANION_HOST` empty the app opens on pairing: a code from `altstar connect`, the demo
  character (code `DEMO`), or the address of your own computer. Settings holds the same choices, plus disconnect and
  "Delete everything stored online". The token and the address sit in a keychain group the widgets share.
- **App Store build:** `./testflight.sh --store` leaves your own address out (with `--check`, nothing is uploaded). What App Review looks at, and the steps in
  App Store Connect, are in [APP-STORE.md](APP-STORE.md).
- **Plain http** works only for a local name, a private address or a tailnet (`NSAppTransportSecurity` in `project.yml`,
  the same places `server.mjs` answers). `PrivacyInfo.xcprivacy` (app and widget) declares what is collected; change it
  together with `site/privacy.html` and the App Privacy answers.
- Widgets refresh about every 15 minutes and whenever the app opens; long-press a widget → Edit Widget to follow a
  different character. They keep the last good read when the computer is out of reach.
- Debug builds launched with `-widgetShots` render every widget size to `Documents/shots/` for checking the look.
- **The frame.** The app draws its own docked tab bar: the system one folds a sixth tab into "More", which puts a second bar
  on top of the page. The web pages fill the screen and get the status bar's height as `--safe-top`; letting the web view
  add insets as well pushes the page down.
- `./screens.sh [out] [testForever|testRetail]` uses the app on a simulator (needs Node): every tab scrolled, typed in and
  come back to, a picture of each step, and a failure if the top bar moves. GitHub runs it on every pull request, and the
  pictures are kept with the run.
