// Icons for spells and items: Wowhead's icon name (nether.wowhead.com knows spell and item ids), then the icon CDN,
// kept on disk. When Wowhead does not know the id, Transmogify can draw the game's own icon by fileDataID (it
// reads the game over ssh and is sometimes down, so: 5 s and move on). The phone gets a lettered tile otherwise.
import fs from "node:fs";
import path from "node:path";
import { request } from "./http.mjs";
import { DATA as DATA_ROOT } from "./paths.mjs";

const DATA = DATA_ROOT;
const DIR = path.join(DATA, "icons");
const NAMES = path.join(DATA, "icon-names.json");
const TRANSMOGIFY = process.env.COMPANION_TRANSMOGIFY || "http://127.0.0.1:4190";
fs.mkdirSync(DIR, { recursive: true });

// file number → icon name, for currencies and dungeons: DATA/icon-files.csv, the "id;interface/icons/name.blp" lines of
// the community listfile (optional). Read once, on the first question.
let files = null;
function fileName(id) {
  if (!files) {
    files = new Map();
    try {
      for (const line of fs.readFileSync(path.join(DATA, "icon-files.csv"), "utf8").split("\n")) {
        const m = /^(\d+);interface\/icons\/(.+)\.blp/i.exec(line);
        if (m) files.set(m[1], m[2].toLowerCase());
      }
    } catch { /* none: Transmogify or a letter */ }
  }
  return files.get(String(id)) || null;
}

let names = {};
try { names = JSON.parse(fs.readFileSync(NAMES, "utf8")); } catch { /* first run */ }
const inflight = new Map();
let saveTimer = null;
function saveNames() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => fs.writeFileSync(NAMES, JSON.stringify(names)), 500);
}

async function iconName(kind, id) {
  const k = `${kind}:${id}`;
  if (k in names) return names[k];
  // retail first, then WoW Forever (dataEnv 16): Forever-only items such as 274959 Farholde Horns are only there
  names[k] = null;
  for (const env of [1, 16]) {
    try {
      const res = await fetch(`https://nether.wowhead.com/tooltip/${kind}/${id}?dataEnv=${env}&locale=0`, { signal: AbortSignal.timeout(8000) });
      const data = res.ok ? await res.json() : null;
      if (data && typeof data.icon === "string" && /^[a-z0-9_]+$/i.test(data.icon)) { names[k] = data.icon.toLowerCase(); break; }
    } catch { /* try the next */ }
  }
  saveNames();
  return names[k];
}

async function download(url, timeout) {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeout) });
  if (!res.ok) return null;
  const buf = Buffer.from(await res.arrayBuffer());
  return buf.length > 200 ? buf : null;
}

// → { file, type } or null. fileId is the game's fileDataID when the addon saw one.
export function icon(kind, id, fileId) {
  if (kind === "file") fileId = id;                    // a currency or dungeon: only the game's own file number is known
  if (!["spell", "item", "file"].includes(kind) || !/^\d+$/.test(String(id))) return Promise.resolve(null);
  const base = path.join(DIR, `${kind}-${id}`);
  for (const ext of [".jpg", ".png"]) if (fs.existsSync(base + ext)) return Promise.resolve({ file: base + ext, type: ext === ".jpg" ? "image/jpeg" : "image/png" });
  const key = `${kind}:${id}`;
  if (inflight.has(key)) return inflight.get(key);
  const job = (async () => {
    try {
      const name = kind === "file" ? fileName(id) : await iconName(kind, id);
      if (name) {
        const buf = await download(`https://wow.zamimg.com/images/wow/icons/large/${name}.jpg`, 8000).catch(() => null);
        if (buf) { fs.writeFileSync(base + ".jpg", buf); return { file: base + ".jpg", type: "image/jpeg" }; }
      }
      if (fileId) {
        const res = await request(`${TRANSMOGIFY}/icon/${fileId}.png`, { timeout: 5000 }).catch(() => null);
        const buf = res?.ok && res.body.length > 200 ? res.body : null;
        if (buf) { fs.writeFileSync(base + ".png", buf); return { file: base + ".png", type: "image/png" }; }
      }
      return null;
    } finally { inflight.delete(key); }
  })();
  inflight.set(key, job);
  return job;
}

// Warm the cache for a model, six at a time, in the background.
export function prefetch(refs, fileIcons = {}) {
  const jobs = [...refs.spells.map(id => ["spell", id]), ...refs.items.map(id => ["item", id])]
    .filter(([k, id]) => !fs.existsSync(path.join(DIR, `${k}-${id}.jpg`)) && !fs.existsSync(path.join(DIR, `${k}-${id}.png`)));
  let next = 0;
  const worker = async () => { while (next < jobs.length) { const [k, id] = jobs[next++]; await icon(k, id, fileIcons[`${k}:${id}`]).catch(() => null); } };
  return Promise.all(Array.from({ length: Math.min(6, jobs.length) }, worker));
}
