# altstar ✦

*a little piece of another world.*

**Your World of Warcraft character, on your phone and in your AI.** One free addon saves your talents, every keybind
on every bar and form, your gear, a spec guide wired to your own keys and a journal of your nights. A small app on
your computer shows it on your phone, and an MCP server lets Claude, ChatGPT, Codex, Cursor and Gemini read it.

**Site and live demo:** https://realworldbuilder.github.io/altstar/

| Spellbook | Guide | Build | Journal |
|---|---|---|---|
| ![Every spell with the key it is bound to](site/img/keys.webp) | ![The spec guide with the player's own key on every step](site/img/guide.webp) | ![Saved talent loadouts with copy buttons](site/img/build.webp) | ![A timeline of the night: deaths, quests, achievements](site/img/journal.webp) |

## Install

1. **The addon.** Download `Altstar-<version>.zip` from [Releases](https://github.com/realworldbuilder/altstar/releases/latest)
   and unzip it into `World of Warcraft/_retail_/Interface/AddOns`. (Or, with Node: `npx github:realworldbuilder/altstar install-addon`.)
   Coming from WoW Companion? The zip's `Companion` folder replaces the old add-on and hands its characters and journal
   to altstar the first time you log in. The old save file is not changed.
2. **In game,** type `/altstar save`.
3. **The phone app.** On the computer that runs WoW, with [Node 20+](https://nodejs.org):

   ```bash
   npx github:realworldbuilder/altstar
   ```

   It prints `http://<your computer>:4210`. Open that on your phone on the same Wi-Fi (or over Tailscale), then
   Share → Add to Home Screen.

### Away from home (early)

`connect` publishes a copy of your characters to a hosted app and prints a code for your phone. It is optional, other
players' chat and names are removed first ([privacy](https://realworldbuilder.github.io/altstar/privacy.html)),
and `disconnect` deletes everything. It is not open to everyone yet, so it asks for the address of a hub:

```bash
ALTSTAR_HUB=<address> npx github:realworldbuilder/altstar connect
```

To run your own hub, see [`cloud/README.md`](cloud/README.md).

WoW in an unusual folder? `ALTSTAR_WOW="D:\Games\World of Warcraft\_retail_"`.

## Your AI

```bash
# Claude Code
claude mcp add wow -- npx -y github:realworldbuilder/altstar mcp
```

Claude Desktop, Cursor, Codex, Gemini CLI and anything else that speaks MCP:

```json
{ "mcpServers": { "wow": { "command": "npx", "args": ["-y", "github:realworldbuilder/altstar", "mcp"] } } }
```

Tools: `list_characters`, and `get_character` with any of the sections `character`, `stats`, `gear`, `talents`
(loadout, import string, every talent taken with its text, saved loadouts), `keybinds` (every key on every bar and
modifier, each ability's tooltip), `guide` (opener and priorities on your keys, unbound steps, talents to learn),
`progress` (retail: level, vault, keys, lockouts, renown, currencies, professions, quests) and `journal` (recent days). Then ask: *"What am I doing wrong in my opener?"*, *"Which of my keys are wasted?"*,
*"Write last night up as a journal entry."*

No MCP? Paste JSON into any chat:

```bash
npx github:realworldbuilder/altstar export --only talents,keybinds    # --list, --character Name, --days 7
```

## The app

- **Week:** your level and rested XP, the Great Vault with what each slot still needs, Mythic+ rating, keystone and season
  bests, raid bosses left, renown, currencies with their weekly caps, professions and the quest log.
- **Character:** portrait, level, spec, item level, stats, every slot in quality colours, the look code.
- **Build:** every spec's saved loadouts with Copy, every talent with its description.
- **Armory:** the character with their gear around them, and the spellbook with your key on every spell; tap for the tooltip.
- **Guide:** the spec guide with the key you actually bound on every step, talents learned/next/later, habits, and
  a warning for any step that is not on a key. Guides are one Lua file each in `addon/Altstar/Guides/`
  (Feral Druid, Marksmanship Hunter so far; pull requests welcome). After editing one, run
  `lua tools/export-guides.lua` so the app has it for older snapshots.
- **Journal:** levels, zones, bosses, deaths, mounts, epic loot, notes, screenshots and (with roleplay on) what you say aloud.
  Add a note from the phone; "Write the chapter" has [Claude Code](https://claude.com/claude-code) write ~150 words
  in your character's voice from the newest day.

## In game

| Command | What it does |
|---|---|
| `/altstar` | who you are, one line |
| `/altstar snap` | take the snapshot now (also on login, level, spec, talent, gear, bar and binding changes) |
| `/altstar save` | write the file now (reloads the UI); the app sees it within 15 s |
| `/altstar note <text>` / `mark [text]` | a journal line / with a picture |
| `/altstar photo` | a screenshot with the UI hidden: the phone's hero picture |
| `/altstar mog` | the look code |
| `/altstar rp on\|off`, `rp party on\|off`, `rp everyone on\|off` | record /say /emote /yell as the journal's chat: your own lines, replies within a scene (2 min after you speak, 1 min after a kept reply) and lines that name you; `everyone` keeps all of earshot; `party` adds the group |
| `/altstar shots on\|off`, `shots clean on\|off` | all automatic pictures (level ups, bosses, marks); the clean ones only (new zones, mounts, epic loot, deaths), which fade the UI out for a moment |
| `/altstar journal on\|off` | the journal itself |

The addon only reads what the game tells it, stores plain values, never secret values, never whispers, never touches
the combat log or a protected API, and has no network access. WoW writes addon files only on `/reload` and logout,
so the phone is as fresh as the last `/altstar save`.

## How it works

```
WoW ──► addon/Altstar ──► WTF/Account/<acct>/SavedVariables/Altstar.lua  (+ Screenshots/)
                                        │ read every 15 s (this computer, or another Mac over ssh)
                                        ▼
        companion.mjs → server.mjs: lib/source → lib/load (Lua parsed as data, never run) → lib/model
                 │                                  │
        mcp / export (lib/agent)            app/ (the phone), port 4210
```

Node built-ins only, no dependencies. The server answers this computer, private networks and Tailscale, nothing else.

| Variable | |
|---|---|
| `ALTSTAR_WOW` | the `_retail_` folder, when it is not found by itself |
| `ALTSTAR_MAC`, `ALTSTAR_RETAIL` | read the game from another Mac over ssh (key login) instead; see `contrib/` for a launchd service |
| `ALTSTAR_RECORDINGS` | the folder your recorder (OBS) saves to: story slides play the seconds you recorded. See [Clips](#clips-from-your-recordings) |
| `ALTSTAR_FFMPEG` | the `ffmpeg` program, when it is not on the PATH (`ffprobe` is looked for beside it) |
| `PORT` (4210), `ALTSTAR_HOST` | `ALTSTAR_HOST=127.0.0.1` keeps it to this computer |
| `ALTSTAR_DATA` | where the app keeps its copy, icons and notes (`~/.wow-companion`) |
| `ALTSTAR_MAIN` | the character to open first |
| `ALTSTAR_FILE` | `export` and `mcp` read this file instead of looking |
| `ALTSTAR_CLAUDE`, `ALTSTAR_TZ` | the `claude` binary for chapters; the journal's time zone |
| `ALTSTAR_PATH=1` | the author's WoW Forever "Path" tab (see `docs/internals.md`); needs the author's Forever Guide project beside it (not public yet) |
| `ALTSTAR_PATCHES`, `ALTSTAR_PATCHES_URL`, `ALTSTAR_CHANGES_DAYS` | the "What changed" card on Path: a folder of patch-watcher reports, where their full pages are served, and how many days back (14) |

## Clips from your recordings

Optional. If you record while you play, a story slide can play the moment itself: a level, a boss kill, a death, a find.

1. Install [ffmpeg](https://ffmpeg.org/download.html) (`brew install ffmpeg`, or `winget install ffmpeg` on Windows).
2. Start altstar with the folder OBS saves to, for example `ALTSTAR_RECORDINGS=~/Movies npx github:realworldbuilder/altstar`.

The journal knows when a moment happened and the recording knows when it began, so the clip is found by the clock. Keep OBS's
file names (they hold the start time), and do not pause a recording: everything after the pause would be off. Clips appear
once the recording has stopped, for the last two days you played. Without a recording the slide shows its picture, as before.

Your recordings are only read. A clip is a silent copy of about 6 to 10 seconds of the middle of the screen, kept in
`ALTSTAR_DATA/clips` (the newest 80). It stays on your own network unless you run `altstar connect --clips`, because names over
people's heads can show. The clip is as sharp as the recording: 1080p or more looks best. With `ALTSTAR_MAC`, the folder is on that Mac, and ffmpeg is needed on both.

## Develop

```bash
node companion.mjs                 # the app
npm test                           # node --test test/*.test.mjs and the addon under a stub client (lua addon/tests/run.lua)
node tools/demo.mjs                # rebuild the site's static demo from test/fixtures/Companion.lua
scripts/pack.sh                    # dist/Altstar-<version>.zip
node tools/shoot.mjs http://127.0.0.1:4210/#keys shot.png   # phone-sized screenshot (Chrome)
```

Release: bump the version in `package.json`, `addon/Altstar/Altstar.toc` and `Core.lua`, then push a tag
`v<version>`; the workflow attaches the zip to a GitHub Release.

## Roadmap

Classic and WoW Forever builds (`Interface: 16001`); guides for every spec; CurseForge and Wago listings; push
notifications ("you dinged 23"); an in-game inbox for notes sent from the phone.

MIT licensed. World of Warcraft is a trademark of Blizzard Entertainment; this project is not affiliated with it.
