# altstar design: "night elf at dusk"

A modern phone app that is plainly Warcraft. The model is a polished mobile game hub (deep violet, rounded cards,
pill buttons, a hero character breaking out of the frame), with Warcraft supplied by three things only: warm gold,
Cinzel for names and titles, and the character's own art. No parchment textures, no fake metal frames, no Blizzard
logos or UI art.

The web app (`app/app.css`) and the native iPhone app (`ios/`) share these tokens. The CSS variables are the source
of truth; `ios/Shared/API.swift` (`extension Color`) mirrors them.

## Colour

| Token | Value | Use |
|---|---|---|
| `--bg` / `Color.night` | `#0b0814` | the page; launch screen (`Night` colour set) |
| `--surface` / `Color.surface` | `#161122` | cards |
| `--surface-2` / `Color.surface2` | `#1f1930` | raised: tiles, insets |
| `--surface-3` | `#2c2443` | chips, ranks |
| `--line`, `--line-2` | violet-white at 8% / 17% | hairlines; stronger for controls |
| `--text` | `#f4f1fa` | body |
| `--muted` / `Color.muted` | `#aba3bf` | secondary text, tile labels |
| `--dim` | `#89819f` | tertiary text, idle tab icons |
| `--gold` / `Color.gold` | `#f5c451` | the accent: one lead number per page, the chosen tab, progress, primary buttons (gradient `--gold-hi` `#ffe7a3` to `--gold-lo` `#c98a22`), text on gold is `--on-gold` `#231405` |
| `--violet` / `Color.violet` | `#8f5cff` | arcane light: the glow behind a hero with no backdrop, XP bars (`#6a3dff` to `--violet-hi` `#c7a2ff`) |
| `--ember` | `#ff9a4d` | "do this" verbs, warnings, the lowest item level, an old save |
| `--live` | `#ff4d6d` | the one live badge ("Next session") |
| `--good` | `#62e39a` | done, ready, synced |
| item quality | the game's hues, lifted until they read as text (`--uncommon` `#55d95f`, `--rare` `#4a9eff`, `--epic` `#bf7cff`) | icon frames and item names only |

The page is ink and stays quiet (`body::before`, `Sky` in SwiftUI: one low violet light). Colour comes from the art: the
character, their screenshots, the icons. Class colour is no longer used for chrome: every character gets
the same gold and violet, so the app looks like one product.

## Type

- **Cinzel** (OFL, `app/fonts/Cinzel.ttf`, bundled in the iPhone app as `UIAppFonts`) for character names, page
  and chapter titles, section titles, step numbers, drop caps. Bold (700) to Black (900). Never for body text or
  small labels.
- **SF Pro** (system) for everything you read quickly: labels, rows, numbers (tabular).
- **New York** (`ui-serif`) for prose: chapters, the Path's lede and notes, tips.

## Shape

Radii: 28 sheets, 20 cards, 14 tiles, 10 small insets, 999 pills. Cards are flat: one surface and a hairline, no sheen, no
shadow, and never a box inside a box. Buttons are pills; the primary is gold, the rest are surface pills with a line.

## Components

- **Header**: the character's face (the cutout, cropped to the head, in a gold ring), a small kicker (`Level 49 ·
  Hunter · WoW Forever`), the name in Cinzel, a gold `▾` when there are several characters; the sync pill at right.
- **Hero + facts** (`heroHTML`, `.hero`; native `CharacterPage.hero`): the character's cutout in front of their own newest
  screenshot, out of focus, with the title over their feet and a strip of two or three facts below. A screenshot has the
  game's bars round its edge, so only its middle is used. With no screenshot, the owner's picture in
  `DATA/backdrops/<retail|forever>.jpg`, else the violet glow. `faceX` finds the head, to centre the hero and crop the
  header's portrait. Path, Week and Character open with it.
- **Figures** (`.stats`): one panel split by hairlines, label above, value in white. Large numbers compact (`108.4k`);
  time as `5h 18m`.
- **Gear**: one row per slot, item level at the right; the lowest item level in ember.
- **Bars** (`.bar`): gold for progress; secondary stats have a colour each.
- **Great Vault**: three slots a row. An earned slot is lit gold with its item level; the others show `3/4` and a bar.
- **Section titles**: Cinzel 20, with at most one fact at the right (`.aside`).
- **Shelf**: a horizontal snap-scrolling row of cards (earlier Journal chapters). Tap opens the bottom sheet.
- **Bottom sheet**: 28 px top corners, a grab handle, blurred scrim.
- **Armory** (the `keys` tab, William's call on 22 Dec 2026: "match the WoW aesthetic and modern glass"): the one place
  that leans into the game's own look. The tab stands in front of his latest screenshot, blurred (`.world`), and its
  panels are frosted glass (`.glass`). Icons sit in a gold-rimmed game frame with the item quality as an inner ring
  (`.frame`), the item tooltip copies the game's tooltip (silver edge, name in quality colour, item level in
  `#ffd100`), stats sit in the character sheet's groups under gold header bars (`.sh`), and the Spellbook is two
  columns of action buttons with the key in the corner. Every frame and rim is CSS, not Blizzard UI art.
- **Frame**: header (56 px), one scroller (`#scroll`), tab bar. The page itself never scrolls and the header is the same
  height and wording on every tab, so nothing moves but the content. A poll that finds nothing new redraws nothing. In the iPhone app the header is drawn once by the app, over every tab (`Root.header`; `?app=2`): a web page keeps its own underneath in the same place, seen only dimmed under a sheet. A sheet or a story tells the app (`shell("chrome")`), and both of the app's bars step aside. A page that has no answer yet shows `.skel`, never an empty screen.
- **Tab bar**: docked, full width, a hairline above, gold for the chosen tab; hidden in the iPhone app (`?app=`), which draws the same bar itself.
- **Edges**: everything lines up on 16 px.

- **The mark** (`.mark`; native `Mark`, `Brand`, `Star`): the app icon's gold star on violet, 76 px. It opens every screen that has
  no character on it: pairing, no save yet, no connection, Settings. Never beside a character.
- **Widgets**: the same tokens, Cinzel for the name (the font is bundled in the widget too), the violet XP bar.
- **The site** (`site/index.html`): the same colours and type as the app. Its screenshots are the demo's own tabs.

## Checking a change

`node tools/shoot.mjs "http://127.0.0.1:4210/?c=<key>#<tab>" out.png 1400` draws a tab at iPhone size in headless
Chrome. Look at every tab before calling a visual change done: Path (Week on a retail character), Character, Build, Armory (`#keys`, `#keys/spellbook`), Journal (and Guide on
a retail character).

**The cast row** (`#cast`): everyone you play, as stories: a gold ring while there is news you have not seen, then the
name, the latest news and how long ago. A tap plays the story full screen (`app/stories.js`; slides from
`lib/moments.mjs`: the last two days of play, the newest chapter, what is next), and closing it shows that character. It
sits under the header on the first tab and Character. In
the iPhone app a pick there is posted to the native shell (`character` message), so every tab moves together. A Forever
character with no portrait file is drawn by Mogshot from `data/looks.json` (`race`, `sex`, `choices`) in today's gear.

**A shared slide** (`app/share.js`): Share, beside the close button, draws the slide again as a 1080 x 1920 JPEG and opens the
share sheet. Same art, type and tokens as the slide, with room at the top and bottom for Instagram's own bars. A small gold
`altstar ✦` sits at the top right. Beyond that it carries only what the slide shows (never more of a screenshot than was on screen) and drops the "2 d ago", which would soon be wrong.
A slide with a clip (`.has-clip`) plays it silently behind the words and lasts at least as long as the clip; sharing it sends its still.
Change `.st` in `app.css` and `slideCard` together.
**One picture, one slide.** A slide plays its own clip or shows its own screenshot; one with neither draws what it knows (`look` and `data` from
`lib/moments.mjs`, drawn by `app/scenes.js` for the screen and the shared picture alike): `climb` levels as steps a day, `tally` the day in numbers,
`route` zones down a line, `foes` deaths as bars, `loot` and `spells` as the game's icons, `bosses`, `party` (classes, never names), `quests`, `page` a
chapter's opening, `next` the ring to the next level. The first four put the words on top. `art` is the character alone (`pose` 0 front, 1 close, 2 aside; a
death only the outline), and they stand beside one drawing a story at most. Each kind of slide has its own light (`GLOW`). Every number comes from the
journal or the add-on; a scene without enough to show is left out.
