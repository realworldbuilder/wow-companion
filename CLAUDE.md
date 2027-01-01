# altstar

Your World of Warcraft character on your phone and in your AI. Public repo (MIT): realworldbuilder/wow-companion.

- `addon/Altstar/`: the retail add-on (Lua) that saves talents, keybinds, gear, guide and journal.
- `server.mjs` + `lib/`: the Node server (no dependencies) the phone talks to: the API, icons, portraits and cutouts,
  the MCP server (`lib/agent.mjs`), the Forever Path (`lib/forever.mjs`, `tools/forever.py`) and Rambleon chapters
  (`lib/stories.mjs`).
- `lib/moments.mjs`: story slides, each with a `look`; `app/scenes.js` draws the looks (`DESIGN.md`, "One picture, one slide").
- `lib/clips.mjs`: story clips cut from the player's own recordings (`ALTSTAR_RECORDINGS`, off by default; `docs/internals.md`).
- `app/`: the web app (vanilla JS, hash-routed tabs: Path (Forever) or Week (retail, `app/week.js`; the tab id stays `path`), Character, Build, Armory (the tab id stays `keys`: the game's character screen with the model in 3D from `lib/model3d.mjs`, and the spellbook), Guide, Journal).
- `ios/`: the native iPhone app (SwiftUI shell: its own top bar and docked tab bar over every tab, native Character page, each other tab a WKWebView on
  `/?app=2&c=<key>#<tab>`; Home and Lock Screen widgets). `ios/README.md` covers building.
- `cloud/`: the hosted app (`cloud/README.md`): `hub.mjs` stores what `lib/cloud.mjs` publishes; pairing page `app/pair.js`. Live at
  https://altstar.nethead-web.workers.dev; deploying is by hand (`cloud/README.md`).
- `site/`: the GitHub Pages site and demo. `docs/internals.md`: how each tab and the sync work.
- `ROADMAP.md`: where the app is heading (What changed, codes and tracker, Ask, what others run, spec pages).

## Rules

- **Design**: follow `DESIGN.md` ("night elf at dusk"). Tokens live in `app/app.css` `:root`, mirrored in
  `ios/Shared/API.swift`. Change both together. Screenshot every tab at phone size before calling a visual change
  done (`tools/shoot.mjs`; the iPhone app: `ios/screens.sh`).
- **No Blizzard branding**: game icons and the player's own character renders are fine; logos and UI art are not.
- **Web changes need no reinstall**: the iPhone app loads the web tabs live (app.js/app.css cache 5 minutes).
  Native changes (Swift, Info.plist, fonts) need a new build on the phone.
- Tests: `npm test` (node --test + the add-on's Lua tests).

Machine-specific notes (where it runs, how to ship to the phone) are in `CLAUDE.local.md`, which is not committed.
