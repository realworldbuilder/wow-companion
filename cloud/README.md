# The hosted altstar

A player's phone, anywhere, without a network setup. Their computer builds every page and publishes the finished files;
the hub stores them, hands out pairing codes and deletes on request.

- `hub.mjs`: all the logic, on web-standard Request/Response. `worker.mjs` runs it on Cloudflare (D1, KV, static
  assets), `local.mjs` in Node (`node cloud/local.mjs`, port 4211). `test/cloud.test.mjs` tests it.
- `../lib/cloud.mjs`: the sender. `scrub()` runs on the player's computer, before anything is sent.
- `build.mjs`: fills `public/` with the app and the demo character (code `DEMO`, no account).

## What is stored

A random account id, hashes of the tokens and codes, and the files: character, gear, talents, keybinds, the player's own
journal, portraits, icons. Never sent: what other players said, the names of people grouped with. Off unless the player
asks: screenshots (`--shots`), clips (`--clips`) and chapters (`--chapters`), which can show or quote other players. Known gap: a death to
another player keeps the killer's name, because the add-on does not say whether a killer was a player.

A code has 8 characters, works once and lasts 10 minutes. The computer's token writes; a phone's token only reads,
disconnects itself or deletes the account. Limits: 6 MB a file, 80 MB an account. Erased after 180 days unused.

## Put it online (once; done 29 Dec 2026, https://altstar.nethead-web.workers.dev)

    cd cloud && npx wrangler@4 login
    npx wrangler@4 d1 create wow-companion          # put the id it prints in wrangler.jsonc
    npx wrangler@4 kv namespace create wow-companion-files   # and this id
    npx wrangler@4 d1 execute wow-companion --remote --file schema.sql

KV on the free plan takes 1,000 writes a day, about five new players (some 200 files each the first time). R2 has no such
limit but needs a card on the account: swap the `blobs` line in `worker.mjs` before opening this to many players.

The app was called WoW Companion first, so two workers share the one database and file store: `altstar`, and `wow-companion`
at the old address, for phones and computers that connected there. The database and store keep their old names.

Clips (`--clips`) are about half a megabyte to 2.5 MB each, up to ten a character. The free KV plan holds 1 GB in all, so some
50 to 200 players with a full set, and each clip costs two of the day's 1,000 writes. R2 is the place for them: 10 GB free, then
$0.015 a GB a month, with no charge for sending them out. Deploy the hub before anyone uses `--clips`: an older one refuses the files.

Every release, both: `node cloud/build.mjs && cd cloud && npx wrangler@4 deploy && npx wrangler@4 deploy --name wow-companion`. Then a player runs
`ALTSTAR_HUB=<address> npx github:realworldbuilder/wow-companion connect`; once the address is settled it becomes the default.

The privacy page (`site/privacy.html`) describes this; change both together.
