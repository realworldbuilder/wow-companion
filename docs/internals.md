# Internals and notes (from the 0.1 README)

## Tabs

- **Path** (the opening tab, 29 Nov 2026): the Forever character's next session, for reading away from the game.
  `lib/forever.mjs` copies every `_forever_` `ForeverGuide.lua` and the installed AddOn's `PlanData.lua` from the
  MacBook into `data/forever/` every 15 s; `tools/forever.py` borrows the ForeverGuide companion's own parser and
  facts (`FOREVERGUIDE_REPO`, default `~/projects/forever-guide-addon`) and writes the model: the plan that is
  waiting (or in use), each task's tick by the AddOn's rules, objectives from the quest log, where to do it from
  `knowledge/how.json`, xp to the next level against what the path pays, the rest of the log, the zone chain and
  dungeons ahead. Read-only; the game owns the ticks. "Write a fresh path" runs `fg plan` (what `/fg plan` does).
  A fresh path is also written by itself when the game is quit with a save newer than the path (`autoDecision`;
  it reads the ForeverGuide watcher's log first so one save is never planned twice; `ALTSTAR_AUTOPLAN=0` turns it
  off). A save written by quitting can be empty (character block, quest log contents, completed list: the client
  answers with nothing while it shuts down), so the model and the planner use a copy mended from the last full
  save (`data/forever/good/`, `tools/forever.py --mend`).
  `/api/forever`, `POST /api/forever/plan`. The phone keeps the last copy for when the mini is out of reach.

  **What changed** (23 Dec 2026, roadmap phase 1): a card on Path after the xp card, and `#path/changes` for the
  whole list. `lib/changes.mjs` reads a patch watcher's JSON from `ALTSTAR_PATCHES` (the guide's
  `tools/patchwatch.mjs`: `<from>-<to>.json` per client build, `hotfixes-<build>-<push>.json` per timer report of new
  hotfix pushes; the cumulative `hotfixes-<build>.json` and the overwritten `-new.json` are not read) for the last
  `ALTSTAR_CHANGES_DAYS` (14) days and sorts each report for the character: their class's spell lines, tagged
  "on your bars" (the Kit's action bars) or "your talent"; gear they wear, or can wear from 5 levels under to 10
  over theirs (armour and weapon types by the classic rules, `BEST_ARMOR` / `WEAPONS`); a count of everything else.
  The card leads with the newest report that has something for them. `GET /api/changes/<key>`; Forever characters
  only. `ALTSTAR_PATCHES_URL` links each report's full page (hidden in the iPhone app, whose web views do not open
  new windows). Reports written before 23 Dec carry no item types, so their items are matched on level and class only.

- **Character**: hero picture (the last `/altstar photo`, else a Mogshot portrait from Transmogify), level, spec,
  ilvl, stats, the gear doll in quality colours, the MOG2 look code.
- **Build**: every spec's saved loadouts with Copy (paste the import string in game), talents with descriptions. A
  Forever character has one talent code instead (`ForeverGuideDB.kit.talents.importString`). Where the browser blocks
  copying, a sheet shows the code to select by hand.
- **Armory** (tab id `keys`): the game's character screen. *Character*: the character in 3D (`<model-viewer>`, vendored in
  `app/vendor/`, drag to turn) from `GET /model/<key>.glb`, which `lib/model3d.mjs` builds with Mogshot's GLB export from
  the MOG2 code (or `looks.json` `code` for a Forever character) plus today's gear, cached by spec in `data/models/`;
  the gear slots round it as the game lays them out (tap one for the item) and the attributes. *Spellbook*
  (`#keys/spellbook`): every attack and spell with its key in the corner, bound ones in keyboard order; tap for the tooltip.
- **Guide**: the spec guide with the key you actually bound on every step, talents learned/next/later, habits, and a
  warning for any step that is not on a bound key. Guides are one Lua file each in `addon/Altstar/Guides/`
  (Feral Druid, Marksmanship Hunter); `lua tools/export-guides.lua` mirrors them to `lib/guides.json` so the server
  can show a guide for a snapshot taken before that guide file was in the game.
- **Journal**: the timeline with pictures and in-character chat as speech, a note from the phone, and
  "Write the chapter": `claude` writes ~150 words in the character's voice from the newest day.

## In game

| Command | What it does |
|---|---|
| `/altstar` | who you are, one line |
| `/altstar snap` | take the snapshot now (also on login, level, spec, talent, gear, bar and binding changes) |
| `/altstar save` | write the file now (reloads the UI); the phone sees it within 15 s |
| `/altstar note <text>` / `mark [text]` | a journal line / with a picture |
| `/altstar photo` | a screenshot with the UI hidden: the phone's hero picture |
| `/altstar mog` | the Mogshot code |
| `/altstar rp on\|off`, `rp party on\|off`, `rp everyone on\|off` | record /say /emote /yell as the journal's chat: your own lines, replies within a scene (2 min after you speak, 1 min after a kept reply) and lines that name you; `everyone` keeps all of earshot; `party` adds the group |
| `/altstar shots on\|off`, `shots clean on\|off`, `journal on\|off` | all automatic pictures; only the clean ones (new zones, mounts, epic loot, deaths: `ns.CleanPicture` in Journal.lua); the journal itself |

The addon only reads what the game tells it, stores plain values, never secret values, never whispers, and never
touches the combat log or a protected API. SavedVariables are written by the game on `/reload` and logout, so the
phone is as fresh as the last `/altstar save`.

## Run it

```bash
node server.mjs                       # http://127.0.0.1:4210 and the Tailscale address
tools/install-addon.sh                # rsync the addon to the MacBook's retail AddOns folder
node tools/shoot.mjs http://127.0.0.1:4210/#keys shot.png   # a 390px phone screenshot with headless Chrome
```

Service: `cp com.william.wow-companion.plist ~/Library/LaunchAgents/ && launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.william.wow-companion.plist`;
restart with `launchctl kickstart -k gui/$(id -u)/com.william.wow-companion`; log `~/Library/Logs/wow-companion.log`.

Environment: `PORT` (4210), `ALTSTAR_MAC` (the Mac that runs WoW; unset: this computer), `ALTSTAR_RETAIL` (the `_retail_` folder on
it), `ALTSTAR_DATA` (data/), `ALTSTAR_TRANSMOGIFY` (http://127.0.0.1:4190), `ALTSTAR_CLAUDE`, `ALTSTAR_TZ`, `ALTSTAR_RECORDINGS` and `ALTSTAR_FFMPEG` (clips, below).
`data/looks.json` adds barber choices per character for the portrait until the addon captures them (sit in a barber chair once).
Until `Altstar.lua` exists the server reads `RPSpec.lua` (same schema) so the app works before the first save.

Tests: `lua addon/tests/run.lua` (the addon under a stub client). After editing a guide: `lua tools/export-guides.lua`,
then `tools/install-addon.sh` and `/reload` in game.

## Clips (`lib/clips.mjs`)

Once a minute, for the moments the stories cover (`clipCandidates` in `lib/moments.mjs`): find the recording that was running,
copy those seconds without re-encoding (in ssh mode the game's Mac does only that, at low priority), then crop, scale and
encode here. A clip where the picture stands still for over half its length is thrown away: OBS keeps recording when it
loses the game window. `data/clips/index.json` remembers what was cut or refused; delete an entry to try it again.
A clip hangs on its journal entry (`clip`), as a screenshot does (`shot`), and `scrub()` drops it unless `--clips` was given.
The iPhone app plays clips from the build that adds `inline=1` to its address; older builds show the still.

## Workarounds the addon limits need

- **Out of the game:** only SavedVariables, only on reload/logout. The mini polls the file's mtime over ssh and
  pulls new screenshots the same way. The phone shows "synced N min ago" and the hint.
- **Into the game (not yet built):** an addon can't read a file at runtime, but a Lua file loaded as code is read
  on every /reload (Rambleon's Chapters.lua trick). `Inbox.lua` could carry phone notes and the day's plan into
  `/altstar inbox`. A keystroke bridge (osascript on the MacBook with Accessibility granted to sshd) would let the
  phone `/em` or `/altstar save` for real; computer use from the desktop app can already type into the chat box.
- **No addon at all:** the Battle.net Profile API (client at develop.battle.net) gives gear, specs, talents and
  renders for any character; nothing here uses it yet.

## Ideas bank

Per-character home-screen icons; a Forever (classic) build (`Interface: 16001`) with Rambleon's flavor hint;
scenes from the chat (Rambleon's scenes.py); push the chapter to the Discord guide channel; a native Swift shell with
notifications ("you dinged 23"); CurseForge release via `.pkgmeta`; guides for the other classes and specs; scenes could also end on a zone change or a `/altstar scene` command.
