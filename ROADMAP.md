# Roadmap: from your character to the community

Written 23 Dec 2026. The model is [CODMunity](https://codmunity.gg/), the Call of Duty hub: meta rankings,
weapon pages, copyable build codes, a weekly "what changed", pro loadouts next to the tier list, a camo
tracker and an AI assistant called Kit. They are a strong guide to what keeps players coming back.

The difference is where the data starts. CODMunity knows only what players paste or screenshot into it. The
Companion already reads the character's own save: gear, stats, talents with the import string, bars, the
Forever Guide path, the journal. So we build the personal layer first, which CODMunity cannot do, then pool
what players choose to share (OpenXP), and build meta pages last, on top of real counts.

## What we take, and what we skip

| CODMunity | Here | Phase |
|---|---|---|
| "What changed this week", with before and after values | Forever builds and hotfixes, filtered to your class and level | 1 |
| Build codes with a copy button | The talent import string and the MOG2 transmog code | 2 |
| Camo tracker | Pre-BiS slots, profession skill-ups, dungeons left in your level range | 2 |
| Kit, the assistant that shows a change for you to approve first | Ask: questions about your character, answers that propose a change you approve | 3 |
| Pro and creator loadouts next to the meta | What players at your class and level actually run, from shared saves | 4 |
| Tier lists, weapon pages | Spec pages by level band, always with the sample size | 5 |
| Screenshot import | Not needed: the add-on saves the data | none |
| Item and spell database | Not ours to build: link WarcraftDB and Wowhead (`dataEnv=16` for Forever) | none |
| Giveaways, gated content | No. Guide data stays open | none |

## Phase 1: What changed

A tab, or the top card of Path, that says what the latest Forever build or hotfix changed, as old → new.

- **Source:** the guide's patch watcher (`tools/patchwatch.mjs` in the content project). It already snapshots
  every new client build, diffs it against the last, decodes the hotfix cache and writes `patches/*.json` and
  `.md` beside a line in the creator suite's Inbox every 30 minutes. Items, spells, talents, recipes and sets show
  there. Loot tables and quest text live on Blizzard's servers, so drop changes do not.
- **New here:** the server reads the patch JSON from a configured folder, keeps only what is new since the last
  check (the per-build `hotfixes-<build>.json` covers the build's whole life and is not "this week"), and sorts it
  for the character: their class and armour type first, items they can wear within 10 levels, spells they have on
  their bars, recipes for their professions. Everything else folds under "Everything else".
- **Done when:** a hotfix shows on the phone within an hour, and the first card is about the player's own class.
- **Status, 23 Dec 2026:** built. The card on Path and `#path/changes` (`lib/changes.mjs`, `GET /api/changes/<key>`,
  `test/changes.test.mjs`). The patch watcher now writes item fields (slot, level, classes, armour or weapon type),
  each build's date, and one `hotfixes-<build>-<push>.json` per timer report. Not done: recipes for the player's
  professions (the watcher counts recipe rows but does not list them), and the full-report link inside the iPhone
  app (its web views do not open new windows).

## Phase 2: Your codes and your tracker

- **Copy buttons.** `ForeverGuideDB.kit.talents.importString` is already saved by Kit.lua: put it on Build with a
  Copy button. On an Apple setup Universal Clipboard carries it from the phone to the Mac running the game. Add the
  MOG2 code (Transmogify) on Character the same way. *Unverified:* that a Forever import string pastes back into the
  Forever talent window. Test it once before shipping the button.
  **Status, 30 Dec 2026:** the talent code button is built on Build; the paste test and the MOG2 code are not done.
- **Pre-BiS tracker.** The pre-BiS lists (`research/prebis-<class>-<spec>-*.json`, about 20 specs, built from
  three sites agreeing and checked against WarcraftDB) against the equipped gear from Kit: "6 of 16 slots, next:
  <item> from <dungeon>". Forever has no specs, so the player picks the list once.
- **Progress tiles.** Profession skill against the client's yellow and grey ranks (`tools/profdata.mjs`); dungeons
  in range not yet run (from the journal); xp to the next level against what the path pays.
- **Done when:** the Build tab copies a code that loads in game, and the tracker updates after one logout.

## Phase 3: Ask

An Ask sheet on every tab: "what should I replace next", "is this quest worth it", "where does this drop".

- **Knowledge:** the Discord help desk's handbook and WarcraftDB lookups (forever-guide-bot `kb/`), plus this
  character's model from the server. `lib/agent.mjs` already exposes the character as an MCP server.
- **The CODMunity rule:** an answer that would change something (write a fresh path, set the next gear target, add
  a note to the journal) shows the change as a card with Approve. Nothing changes without the tap.
- **Model:** fine on the owner's own machine through the Claude CLI. Anything other players can reach needs an
  API key, not a subscription CLI.
- **Done when:** three real questions from a play night get answers that link WarcraftDB, and one approved change
  lands.

## Phase 4: What others run

The OpenXP loop, applied to builds. See `OPENXP-PLAN.md` in the guide's content project.

- **In:** a player chooses to share their kit (talents, gear by slot, level, class), through `/fg share` or the
  Companion's own upload. Counts only: no character names, no realm, no chat. The bot already reads `/fg share`
  cards in the public guide-reports channel.
- **Pooled:** by class and level band (10 to 19, 20 to 29 …): talents most picked, items most worn per slot. The
  pooled data is published openly, like the rest of OpenXP.
- **Shown:** on Build, "Hunters at 40 to 49: 71% take <talent> (n = 34)", next to the player's own choice.
- **Needs a yes before any of it is built:** collecting from other players and opening any endpoint.
- **Done when:** one band has 30 or more shared kits and the numbers show on the phone.

## Phase 5: Spec pages

Only once phase 4 has data. A page per class and level band: what people run, the pre-BiS list, what the last
patch changed for them. A tier list only where every row has enough shared kits behind it, and the sample size is
always on screen. No guessed rankings.

## Across every phase: other players

Today the server reads one player's saves over ssh from the machine that runs the game. For phases 4 and 5 other
players need a way in. Two ways, to choose between:

1. **Each player runs their own Companion** (the repo is MIT already) and only the counts in phase 4 leave their
   machine.
2. **A hosted Companion** that players connect their save to, the way the one-line installer connects the add-on
   to an AI. More reach, and it means accounts, storage and hosting cost.

## Decisions waiting

- **Paid or free.** The guide's data is open (GPL add-on, OpenXP published openly). If there is ever a paid tier,
  it should sell convenience (more Ask answers, no ads, widgets), never lock guide data. Or nothing paid at all.
- **Self-run or hosted** (above).
- **Forever only, or retail too.** Retail has its own first tab since 27 Dec 2026: Week (vault, keys, lockouts, renown,
  currencies, professions, quests), from add-on 0.3.0. Phases 1, 4 and 5 are Forever first.

## Order of work

1. Phase 1, What changed: the data exists, it is a read and a sort.
2. Phase 2, the import-string copy button (after the paste test), then the pre-BiS tracker.
3. Phase 3, Ask, for the owner first.
4. The yes on collecting, then phase 4.
5. Phase 5 when the counts allow.
