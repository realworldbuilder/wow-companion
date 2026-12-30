// Publishing to the hub (cloud/hub.mjs), so the phone works away from home. Everything is taken from this computer's own
// running app, with other players removed first (scrub), and only what changed is sent. Off until `altstar connect`.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { DATA } from "./paths.mjs";
import { momentsFor } from "./moments.mjs";

const FILE = path.join(DATA, "cloud.json");
const sha = b => crypto.createHash("sha256").update(b).digest("hex");
export function settings() { try { return JSON.parse(fs.readFileSync(FILE, "utf8")); } catch { return null; } }
export function saveSettings(s) { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(FILE, JSON.stringify(s, null, 1), { mode: 0o600 }); }
export function forget() { fs.rmSync(FILE, { force: true }); }

const isShot = u => typeof u === "string" && u.startsWith("/shots/");
const SYNC = at => ({ syncedAt: at, macReachable: true, lastError: null, mode: "cloud", hint: "In game, type /reload or log out. Your computer sends the rest." });
const an = w => `${/^[aeiou]/i.test(w) ? "an" : "a"} ${w}`;

/** One character's page as it may leave this computer. Out: what others said, their names, the machine's own details;
 *  screenshots and clips (they show other people's names and chat) and chapters (they quote them) unless the owner asked. */
export function scrub(d, { shots = false, clips = false, chapters = false } = {}) {
  const c = structuredClone(d);
  const at = (c.takenAt || 0) * 1000 || null;
  c.sync = SYNC(at);
  for (const day of c.model.journal || []) {
    day.entries = day.entries.filter(e => e.kind !== "chat" || e.self === true).map(e => {
      const out = { ...e };
      if (e.kind === "group") { const [cls] = String(e.text || "").split(","); out.title = `Grouped with ${an(cls.trim() || "adventurer")}`; out.text = ""; }
      if (!shots) { out.shot = null; out.shotStamp = null; }
      if (!clips) delete out.clip;
      return out;
    });
  }
  if (c.model.journal) c.model.journal = c.model.journal.filter(x => x.entries.length);
  if (c.model.meta) delete c.model.meta.generatedAt;
  if (!shots) { if (isShot(c.hero)) c.hero = c.portrait || null; if (isShot(c.backdrop)) c.backdrop = null; }
  if (!chapters) { c.stories = []; c.chapters = {}; }
  delete c.moments;
  return c;
}

function iconsIn(x, out = new Set(), inProgress = false) {
  if (Array.isArray(x)) for (const v of x) iconsIn(v, out, inProgress);
  else if (x && typeof x === "object") for (const [k, v] of Object.entries(x)) {
    if (Number.isInteger(v) && v > 0) {
      if (k === "spellId" || k === "mountSpell") out.add(`icon/spell/${v}.png`);
      else if (k === "itemId") out.add(`icon/item/${v}.png`);
      else if (k === "icon" && inProgress) out.add(`icon/file/${v}.png`);
    } else iconsIn(v, out, inProgress || k === "progress");
  }
  return out;
}

/** The pages from the app at `base` → Map path → string. */
export async function pages(base, opts = {}) {
  const get = async p => { const r = await fetch(base + p); if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.json(); };
  const list = await get("/api/characters"), out = new Map(), rows = [];
  for (const row of list.characters) {
    const id = encodeURIComponent(row.key), d = scrub(await get(`/api/character/${id}`), opts);
    out.set(`api/character/${row.key}`, JSON.stringify(d));
    rows.push({ ...row, hero: d.hero, backdrop: d.backdrop, moments: momentsFor(d.model, d.stories) });
    if (row.game === "forever") { const ch = await get(`/api/changes/${id}`).catch(() => null); if (ch) out.set(`api/changes/${row.key}`, JSON.stringify(ch)); }
  }
  const forever = rows.some(r => r.game === "forever") ? await get("/api/forever").catch(() => null) : null;
  if (forever) out.set("api/forever", JSON.stringify({ ...forever, sync: { ...SYNC(forever.sync?.syncedAt || null), gameRunning: false }, job: { running: false }, auto: { on: false }, builtAt: undefined }));
  if (rows.length) out.set("api/characters", JSON.stringify({ sync: SYNC(Math.max(0, ...rows.map(r => r.takenAt || 0)) * 1000 || null), characters: rows }));
  return out;
}
/** Every picture those pages show, by path (the address without ?v=) → address on `base`. */
export function pictures(map) {
  const want = new Map();
  for (const text of map.values()) {
    for (const [, u] of text.matchAll(/"(\/(?:portrait|cutout|shots|backdrop)\/[^"]+)"/g)) want.set(decodeURIComponent(u.split("?")[0]).slice(1), u);
    for (const [, u] of text.matchAll(/"(\/clips\/[^"]+)\.mp4"/g)) for (const x of [".mp4", ".jpg"]) want.set((u + x).slice(1), u + x);
    for (const p of iconsIn(JSON.parse(text))) want.set(p, "/" + p);
  }
  return want;
}
export async function fetchPicture(base, url) {
  const r = await fetch(base + url).catch(() => null);
  return r?.ok ? Buffer.from(await r.arrayBuffer()) : null;
}
async function pool(items, n, fn) { let i = 0; await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) await fn(items[i++]); })); }

export async function call(hub, method, p, { token, body, raw } = {}) {
  const r = await fetch(`${hub}/hub/${p}`, { method, headers: { "x-companion": "1", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: raw ?? (body ? JSON.stringify(body) : undefined), signal: AbortSignal.timeout(60000) });
  const out = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(out.error || `hub said ${r.status}`), { status: r.status });
  return out;
}

let sent = null;
/** Send what changed. → number of files sent, or null when nothing had. */
export async function publish(base, s, { force = false } = {}) {
  const map = await pages(base, s);
  if (!map.has("api/characters")) return null;                              // still starting, or nothing saved yet: never wipe the phone
  const mark = sha(JSON.stringify([s.token, [...map]]));
  if (!force && mark === sent) return null;
  const files = new Map([...map].map(([p, t]) => [p, Buffer.from(t)]));
  let missing = 0;
  await pool([...pictures(map)], 6, async ([p, url]) => { const b = await fetchPicture(base, url); if (b) files.set(p, b); else missing++; });
  const { need } = await call(s.hub, "POST", "plan", { token: s.token, body: { files: Object.fromEntries([...files].map(([p, b]) => [p, sha(b)])) } });
  const put = p => call(s.hub, "PUT", "o/" + p.split("/").map(encodeURIComponent).join("/"), { token: s.token, raw: files.get(p) });
  const late = p => p === "api/characters" ? 2 : p.startsWith("api/") ? 1 : 0;       // pictures, then pages, then the list that points at them
  for (const turn of [0, 1, 2]) await pool(need.filter(p => late(p) === turn), 6, put);
  await call(s.hub, "POST", "commit", { token: s.token, body: { paths: [...files.keys()] } });
  sent = missing ? null : mark;                                              // a portrait still being drawn: look again next time
  return need.length;
}
export function start(base) {
  const loop = async () => {
    const s = settings();
    if (s?.token) {
      try { const n = await publish(base, s); if (n) console.log(`hub: sent ${n} file(s)`); }
      catch (e) { console.log(`hub: ${e.message}`); if (e.status === 401) { forget(); console.log("hub: this account was deleted; connect again to use the phone away from home"); } }
    }
    setTimeout(loop, 60000).unref();
  };
  setTimeout(loop, 20000).unref();
}
