# WoW Companion design: "night elf at dusk"

A modern phone app that is plainly Warcraft. The model is a polished mobile game hub (deep violet, rounded cards,
pill buttons, a hero character breaking out of the frame), with Warcraft supplied by three things only: warm gold,
Cinzel for names and titles, and the character's own art. No parchment textures, no fake metal frames, no Blizzard
logos or UI art.

The web app (`app/app.css`) and the native iPhone app (`ios/`) share these tokens. The CSS variables are the source
of truth; `ios/Shared/API.swift` (`extension Color`) mirrors them.

## Colour

| Token | Value | Use |
|---|---|---|
| `--bg` / `Color.night` | `#0e0920` | the page; launch screen (`Night` colour set) |
| `--surface` / `Color.surface` | `#1b1336` | cards |
| `--surface-2` / `Color.surface2` | `#251b46` | raised: tiles, insets, the rising hero card |
| `--surface-3` | `#30245a` | chips, ranks |
| `--line`, `--line-2` | violet-white at 11% / 20% | hairlines; stronger for controls and the hero card |
| `--text` | `#f4f0ff` | body |
| `--muted` / `Color.muted` | `#ada0d2` | secondary text, tile labels |
| `--dim` | `#776b9c` | tertiary text, idle tab icons |
| `--gold` / `Color.gold` | `#f5c451` | the accent: names, numbers, the chosen tab, primary buttons (gradient `--gold-hi` `#ffe7a3` to `--gold-lo` `#c98a22`), text on gold is `--on-gold` `#231405` |
| `--violet` / `Color.violet` | `#8f5cff` | arcane light: the stage glow, XP bars (`#6a3dff` to `--violet-hi` `#c7a2ff`) |
| `--ember` | `#ff9a4d` | "do this" verbs, warnings |
| `--live` | `#ff4d6d` | the one live badge ("Next session") |
| `--good` | `#62e39a` | done, ready, synced |
| item quality | the game's own (`--epic` `#a335ee` …) | icon frames and item names only |

The background is never flat: `body::before` lays two violet glows, a magenta one at the right edge and a few motes
over a vertical night gradient (`Sky` in SwiftUI). Class colour is no longer used for chrome: every character gets
the same gold and violet, so the app looks like one product.

## Type

- **Cinzel** (OFL, `app/fonts/Cinzel.ttf`, bundled in the iPhone app as `UIAppFonts`) for character names, page
  and chapter titles, section titles, step numbers, drop caps. Bold (700) to Black (900). Never for body text or
  small labels.
- **SF Pro** (system) for everything you read quickly: labels, rows, numbers (tabular).
- **New York** (`ui-serif`) for prose: chapters, the Path's lede and notes, tips.

## Shape

Radii: 28 hero card and sheets, 22 cards, 16 tiles, 12 small insets, 999 pills. Cards carry a 4% white top sheen,
a hairline and a soft dark shadow. Buttons are pills; the primary is gold, the rest are surface pills with a line.

## Components

- **Header**: the character's face (the cutout, cropped to the head, in a gold ring), a small kicker (`Level 49 ·
  Hunter · WoW Forever`), the name in Cinzel, a gold `▾` when there are several characters; the sync pill at right.
- **Stage + rise**: the character cutout (`/cutout/<key>.png`, `tools/cutout.py` keys out the render's flat
  backdrop) standing in a violet pool of light, and a card that rises over their feet with the name or the session
  title. Character and Path open with it; the native Character tab does the same.
- **Stat tiles**: label above, value below in gold, tabular. Large numbers compact (`108.4k`); time as `5h 18m`.
- **Section titles**: Cinzel 18 with a small gold lozenge (`.view > h2`, `.sec`, the native `Card` title).
- **Shelf**: a horizontal snap-scrolling row of cards (earlier Journal chapters). Tap opens the bottom sheet.
- **Bottom sheet**: 28 px top corners, a grab handle, blurred scrim.
- **Armory** (the `keys` tab, William's call on 22 Dec 2026: "match the WoW aesthetic and modern glass"): the one place
  that leans into the game's own look. The tab stands in front of his latest screenshot, blurred (`.world`), and its
  panels are frosted glass (`.glass`). Icons sit in a gold-rimmed game frame with the item quality as an inner ring
  (`.frame`), the item tooltip copies the game's tooltip (silver edge, name in quality colour, item level in
  `#ffd100`), stats sit in the character sheet's groups under gold header bars (`.sh`), and the Spellbook is two
  columns of action buttons with the key in the corner. Every frame and rim is CSS, not Blizzard UI art.
- **Tab bar**: on the web a floating rounded bar with a gold glow behind the chosen tab; in the iPhone app the
  native bar (night, gold tint) and the web bar hidden (`?app=1`).

## Checking a change

`node tools/shoot.mjs "http://127.0.0.1:4210/?c=<key>#<tab>" out.png 1400` draws a tab at iPhone size in headless
Chrome. Look at every tab before calling a visual change done: Path, Character, Build, Armory (`#keys`, `#keys/spellbook`), Journal (and Guide on
a retail character).
