// The story of the night: Rambleon's chapters (written on the MacBook into ~/rambleon-addon/exports/markdown as
// <date>-<slug>-journal.md) copied here every two minutes, so the Journal tab can lead with them.
import fs from "node:fs";
import path from "node:path";
import { ssh, shq, MAC } from "./ssh.mjs";
import { DATA } from "./paths.mjs";

const REMOTE = process.env.COMPANION_RAMBLEON_JOURNALS || "rambleon-addon/exports/markdown";
const SITE = process.env.COMPANION_RAMBLEON_SITE || "https://realworldbuilder.github.io/rambleon/example";
const DIR = path.join(DATA, "stories");
const NAME = /^(\d{4}-\d{2}-\d{2})-(.+)-journal\.md$/;
fs.mkdirSync(DIR, { recursive: true });

let lastError = null;
async function tick() {
  if (!MAC) return;
  try {
    // "<mtime> <file>" for the newest 120 chapters
    const out = await ssh(`cd ${shq(REMOTE)} 2>/dev/null && ls -1t *-journal.md 2>/dev/null | head -120 | while read f; do echo "$(stat -f %m "$f") $f"; done; true`, { timeout: 20000 });
    for (const line of out.split("\n").map(s => s.trim()).filter(Boolean)) {
      const [mtime, file] = [Number(line.split(" ")[0]), line.slice(line.indexOf(" ") + 1)];
      if (!NAME.test(file)) continue;
      const local = path.join(DIR, file);
      if (fs.existsSync(local) && fs.statSync(local).mtimeMs / 1000 >= mtime) continue;
      const text = await ssh(`cat ${shq(REMOTE + "/" + file)}`, { timeout: 20000 });
      fs.writeFileSync(local, text);
      fs.utimesSync(local, mtime, mtime);
    }
    lastError = null;
  } catch (e) { lastError = e.message; }
}

export function start() { tick(); setInterval(tick, 120000); }
export function refresh() { return tick(); }

// "91-Rambleon-Birdsong" → "rambleon-birdsong", Rambleon's slug for a live character (name-realm).
function slugOf(key) { return key.split("-").slice(1).join("-").toLowerCase().replace(/[^a-z0-9-]+/g, "-"); }

function parse(file, date, slug) {
  const raw = fs.readFileSync(path.join(DIR, file), "utf8").trim().split("\n");
  const title = (raw[0] || "").replace(/^#\s*/, "").trim();
  const body = raw.slice(1).filter(l => !/^_.*_$/.test(l.trim())).join("\n").trim();
  return { date, title, text: body, url: `${SITE}/${date}-${slug}.html` };
}

export function storiesFor(key) {
  const slug = slugOf(key);
  // The same character under an older realm name too (Forever's "camwow-us2-realm-3-pve" before it was "Birdsong").
  const name = slug.split("-")[0];
  const mine = s => s === slug || s.startsWith(slug + "-") || s.startsWith(name + "-camwow-");
  return fs.readdirSync(DIR).map(f => [f, NAME.exec(f)]).filter(([, m]) => m && mine(m[2]))
    .sort((a, b) => b[1][1].localeCompare(a[1][1])).slice(0, 80).map(([f, m]) => parse(f, m[1], m[2]));
}
export function storiesInfo() { return { lastError }; }
