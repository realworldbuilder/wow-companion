// The Forever character (Rambleon) as a Companion character, so the Character and Journal tabs follow the main and
// not the retail alt. Nothing new runs in the game: this reads what the Forever add-ons already save.
//   ForeverGuide.lua  level, xp, zone, money, hearth, professions, today (lib/forever.mjs already copies and models it)
//   Mogshot.lua       the equipped items with names and quality (account-wide, one entry per character)
//   ForeverGuide.lua  also RambleonDB, every session's events: levels, deaths, bosses, dungeons, quests, flights, chat,
//                     screenshots. Until 2 Jan 2027 that was an add-on of its own; its Rambleon.lua is still read
// Copies live in data/forever/companion/ so the page reads with the MacBook asleep.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ssh, shq } from "./ssh.mjs";
import { parseSavedVariables } from "./luaparse.mjs";
import { buildModel, iconRefs, fileIconsFrom } from "./model.mjs";
import { clipFor } from "./clips.mjs";
import { matchShots, journalStamps } from "./shots.mjs";
import { notesFor } from "./notes.mjs";
import { prefetch } from "./icons.mjs";
import * as forever from "./forever.mjs";
import { DATA as DATA_ROOT } from "./paths.mjs";

const FOREVER = process.env.COMPANION_FOREVER || "/Applications/World of Warcraft/_forever_";
const DATA = path.join(DATA_ROOT, "forever", "companion");
const SHOTS = path.join(DATA_ROOT, "shots");
const PORTRAITS = process.env.COMPANION_FOREVER_PORTRAITS || path.join(os.homedir(), "projects", "wow-forever-guide", "content", "images");
const TZ = process.env.COMPANION_TZ || "America/New_York";
const EVERY = Number(process.env.COMPANION_EVERY || 15000);
const RAMBLEON_RE = /\/WTF\/Account\/[^/]+\/([^/]+)\/([^/]+)\/SavedVariables\/Rambleon\.lua$/;
const MOGSHOT_RE = /\/WTF\/Account\/[^/]+\/SavedVariables\/Mogshot\.lua$/;
const SHOT = /^WoWScrnShot_\d{6}_\d{6}\.(jpe?g|png)$/i;
const MTIMES = path.join(DATA, "mtimes.json");

export const state = { checkedAt: null, syncedAt: null, macReachable: null, lastError: null, failures: 0 };
let mtimes = {};
let builtFrom = null;
fs.mkdirSync(DATA, { recursive: true });
try { mtimes = JSON.parse(fs.readFileSync(MTIMES, "utf8")); state.syncedAt = mtimes._syncedAt || null; } catch { /* first run */ }

const safeKey = (realm, char) => `${realm}-${char}`.replace(/[^\w.-]+/g, "_");
const list = v => Array.isArray(v) ? v : v && typeof v === "object" ? Object.values(v) : [];
const read = f => { try { return parseSavedVariables(fs.readFileSync(f, "utf8")); } catch { return null; } };

// "MMDDYY_HHMMSS" in the MacBook's local time, the way the game names screenshots
const stampFmt = new Intl.DateTimeFormat("en-US", { timeZone: TZ, year: "2-digit", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
export function stampOf(t) {
  const p = Object.fromEntries(stampFmt.formatToParts(new Date(t * 1000)).map(x => [x.type, x.value]));
  return `${p.month}${p.day}${p.year}_${p.hour}${p.minute}${p.second}`;
}

// The nights' events → Companion journal entries (lib/model.mjs journalLine)
export function journalFrom(db) {
  const out = [];
  for (const s of list(db?.sessions)) {
    for (const e of list(s.events)) {
      const base = { t: e.t, zone: e.zone || "", level: e.level };
      switch (e.type) {
        case "LEVEL_UP": out.push({ ...base, kind: "level" }); break;
        case "DEATH": out.push({ ...base, kind: "death", killer: e.killer }); break;
        case "BOSS_KILL": out.push({ ...base, kind: "boss", name: e.name }); break;
        case "ACHIEVEMENT": out.push({ ...base, kind: "achievement", name: e.name }); break;
        case "QUEST_COMPLETED": out.push({ ...base, kind: "quest", name: e.title }); break;
        case "INSTANCE_ENTER": out.push({ ...base, kind: "dungeon", name: e.name }); break;
        case "FLIGHT_PATH_DISCOVERED": out.push({ ...base, kind: "flightpath", name: e.name }); break;
        case "HEARTH_BOUND": out.push({ ...base, kind: "hearth", name: e.name }); break;
        case "SPELL_LEARNED": out.push({ ...base, kind: "learned", name: e.name, id: e.spellID }); break;
        case "BOAT_RIDE": out.push({ ...base, kind: "travel", name: `${e.from} to ${e.to}` }); break;
        case "LOOT": if ((e.quality || 0) >= 3) out.push({ ...base, kind: "loot", name: e.name, quality: e.quality, id: e.itemID }); break;
        case "GROUP_JOIN": out.push({ ...base, kind: "group", name: e.name, text: [e.class, e.level ? `level ${e.level}` : ""].filter(Boolean).join(", ") }); break;
        case "CHAT": out.push({ ...base, kind: "chat", text: e.text, speaker: e.speaker, channel: e.channel || "say", self: !!e.self }); break;
        case "SCREENSHOT": out.push({ ...base, kind: "photo", shot: stampOf(e.t) }); break;
      }
    }
  }
  return out;
}

// One list of nights from both places they are saved. A night in both is the same night: the longer copy.
export function mergeNights(...dbs) {
  const byId = new Map();
  for (const db of dbs) for (const s of list(db?.sessions)) {
    const id = s?.id || `${s?.startedAt}`;
    const have = byId.get(id);
    if (!have || list(s.events).length > list(have.events).length) byId.set(id, s);
  }
  return { sessions: [...byId.values()].sort((a, b) => (a.startedAt || 0) - (b.startedAt || 0)) };
}
const guideSave = key => path.join(DATA, "..", "saved", `${key}.lua`);      // lib/forever.mjs copies it
const nightsOf = (key, guide = read(guideSave(key))) => mergeNights(read(path.join(DATA, `${key}.Rambleon.lua`))?.RambleonDB, guide?.RambleonDB);

const SLOTS = ["head", "neck", "shoulder", "back", "chest", "shirt", "tabard", "wrist", "hands", "waist", "legs", "feet", "finger1", "finger2", "trinket1", "trinket2", "mainHand", "offHand", "ranged"];
// Mogshot keeps one entry per "Name-Realm"; Forever sometimes saves an empty realm, so take the newest for the name
export function gearFrom(mogshotDB, name) {
  const mine = Object.entries(mogshotDB || {}).filter(([k]) => k.split("-")[0] === name).map(([, v]) => v).sort((a, b) => (b.t || 0) - (a.t || 0))[0];
  if (!mine) return { gear: [], at: null };
  const gear = [];
  for (const slot of SLOTS) {
    const id = mine.gear?.[slot];
    if (!id) continue;
    const it = mine.items?.[id] || {};
    gear.push({ slot, id, name: it.name, quality: it.quality });
  }
  return { gear, at: mine.t || null };
}

// The newest still of him from the guide project: images/<name>/<name>-YYYY-MM-DD.png
export function portraitFile(name) {
  const dir = path.join(PORTRAITS, name.toLowerCase());
  const re = new RegExp(`^${name.toLowerCase()}-(\\d{4}-\\d{2}-\\d{2})\\.png$`);
  try { return fs.readdirSync(dir).filter(f => re.test(f)).sort().map(f => path.join(dir, f)).pop() || null; } catch { return null; }
}

// ForeverGuideDB.kit (the add-on's Kit.lua, since 1 Dec 2026): bars with keys, gear, stats, talents, in the Companion
// add-on's snapshot shape. Lua tables come back as objects when they are empty or sparse: make the lists lists.
export function kitFrom(db) {
  const k = db?.kit;
  if (!k || typeof k !== "object") return null;
  const t = k.talents && typeof k.talents === "object" ? { ...k.talents, nodes: list(k.talents.nodes) } : null;
  return {
    takenAt: k.takenAt || null, level: k.level || null,
    bars: list(k.bars).map(b => ({ ...b, buttons: list(b.buttons) })).filter(b => b.buttons.length),
    gear: list(k.gear), stats: k.stats && typeof k.stats === "object" ? k.stats : {},
    talents: t && (t.nodes.length || t.importString) ? t : null,
  };
}

// → [{ key, entry, model, fileIcons, hero, portraitFile, forever }]
export function build() {
  const fm = forever.payload().characters || [];
  const mog = read(path.join(DATA, "Mogshot.lua"))?.MogshotDB;
  const out = [];
  for (const c of fm) {
    const guide = read(guideSave(c.key));
    const ram = nightsOf(c.key, guide);
    const sessions = ram.sessions;
    const kit = kitFrom(guide?.ForeverGuideDB);
    const fromMog = gearFrom(mog, c.name);
    // the kit reads every slot with item levels; Mogshot only what shows on the model
    const gear = kit?.gear.length ? kit.gear : fromMog.gear;
    const gearAt = kit?.gear.length ? kit.takenAt : fromMog.at;
    const journal = [...journalFrom(ram), ...notesFor(c.key)];
    const files = fs.existsSync(SHOTS) ? fs.readdirSync(SHOTS).filter(f => SHOT.test(f)) : [];
    const shots = {};
    for (const [stamp, file] of Object.entries(matchShots(journalStamps(journal), files))) shots[stamp] = `/shots/${encodeURIComponent(file)}`;
    const pfile = portraitFile(c.name);
    // ?v= is the still's date, so a phone that cached the old one fetches the new one
    const portrait = pfile ? `/portrait/${encodeURIComponent(c.key)}.png?v=${path.basename(pfile).slice(-14, -4)}` : null;
    const snapshot = {
      takenAt: c.savedAt,
      character: { name: c.name, realm: "WoW Forever", level: c.level, race: c.race, class: c.class, classFile: c.classFile, faction: c.faction },
      gear, bars: kit?.bars || [], stats: kit?.stats || {}, talents: kit?.talents || undefined,
    };
    const model = buildModel({ key: c.key, snapshot, journal, playedTotal: sessions.reduce((n, s) => n + (s.playedSeconds || 0), 0) || null }, { portrait, shots, clipFor, timeZone: TZ });
    // Wowhead's talent calculator is retail's; a Forever string would draw the wrong tree
    if (model.talents) { model.talents.calcUrl = null; model.talents.nodes.forEach(n => { n.kind = n.kind || "spec"; }); }
    model.forever = {
      displayName: c.displayName, xp: c.xp, xpMax: c.xpMax, money: c.money, zone: c.zone, subzone: c.subzone, hearth: c.hearth,
      professions: c.professions || [], day: c.day || null, gearAt, torn: !!c.torn, kitAt: kit?.takenAt || null,
      plan: c.plan ? { title: c.plan.title } : null,
    };
    const photos = journal.filter(e => e.kind === "photo" && shots[e.shot]).sort((a, b) => b.t - a.t);
    out.push({ key: c.key, game: "forever", entry: { key: c.key, snapshot, journal }, model, fileIcons: fileIconsFrom(snapshot), hero: portrait || (photos[0] && shots[photos[0].shot]), portrait, portraitFile: pfile });
  }
  return out;
}

async function pullShots() {
  // only the pictures the journal points at, newest first
  const keys = new Set((forever.payload().characters || []).map(c => c.key));
  for (const f of fs.readdirSync(DATA)) if (f.endsWith(".Rambleon.lua")) keys.add(f.slice(0, -".Rambleon.lua".length));
  const ram = [...keys].flatMap(key => journalFrom(nightsOf(key)));
  const stamps = new Set(ram.filter(e => e.shot).map(e => e.shot));
  if (!stamps.size) return 0;
  const listing = await ssh(`ls -1 ${shq(FOREVER + "/Screenshots")} 2>/dev/null; true`);
  const have = new Set(fs.readdirSync(SHOTS));
  const there = listing.split("\n").map(s => s.trim()).filter(f => SHOT.test(f));
  const wanted = Object.values(matchShots([...stamps], there)).filter(f => !have.has(f)).sort().reverse().slice(0, 10);
  for (const f of wanted) {
    const buf = await ssh(`cat ${shq(FOREVER + "/Screenshots/" + f)}`, { binary: true, timeout: 30000 });
    if (buf.length > 1000) fs.writeFileSync(path.join(SHOTS, f), buf);
  }
  return wanted.length;
}

let onBuilt = () => {};
export function onChange(fn) { onBuilt = fn; }
export function rebuildNow() { onBuilt(build()); }

export async function tick() {
  state.checkedAt = Date.now();
  let changed = false;
  try {
    const cmd = `for f in ${shq(FOREVER)}/WTF/Account/*/*/*/SavedVariables/Rambleon.lua ${shq(FOREVER)}/WTF/Account/*/SavedVariables/Mogshot.lua; do [ -f "$f" ] && stat -f '%m %N' "$f"; done; true`;
    const lines = (await ssh(cmd)).split("\n").map(s => s.trim()).filter(Boolean);
    state.macReachable = true; state.failures = 0; state.lastError = null;
    for (const line of lines) {
      const m = /^(\d+) (.+)$/.exec(line);
      if (!m) continue;
      const [, mtime, file] = m;
      const r = RAMBLEON_RE.exec(file);
      const local = r ? path.join(DATA, `${safeKey(r[1], r[2])}.Rambleon.lua`) : MOGSHOT_RE.test(file) ? path.join(DATA, "Mogshot.lua") : null;
      if (!local || (mtimes[local] === Number(mtime) && fs.existsSync(local))) continue;
      const text = await ssh(`cat ${shq(file)}`, { timeout: 20000 });
      if (!text.trim() || !parseOk(text)) continue;
      fs.writeFileSync(local, text);
      mtimes[local] = Number(mtime);
      changed = true;
    }
    if (await pullShots()) changed = true;
    if (changed) { state.syncedAt = Date.now(); mtimes._syncedAt = state.syncedAt; fs.writeFileSync(MTIMES, JSON.stringify(mtimes)); }
  } catch (e) {
    state.macReachable = false; state.failures += 1; state.lastError = e.message;
    if (state.failures <= 3 || state.failures % 20 === 0) console.log(`forever character: ${e.message}`);
  }
  // rebuild when our files or the ForeverGuide model moved on
  const fb = forever.payload().builtAt;
  if (changed || fb !== builtFrom) { builtFrom = fb; onBuilt(build()); }
}
// a save caught mid-write does not parse: keep the last good copy
function parseOk(text) { try { parseSavedVariables(text); return true; } catch { return false; } }

export function start() {
  const loop = async () => { await tick(); setTimeout(loop, state.failures >= 3 ? EVERY * 4 : EVERY); };
  loop();
}

export function syncInfo() {
  const f = forever.payload().sync;
  return {
    syncedAt: Math.max(state.syncedAt || 0, f.syncedAt || 0) || null, checkedAt: state.checkedAt, source: "Forever",
    macReachable: state.macReachable ?? f.macReachable, lastError: state.lastError || f.lastError, gameRunning: f.gameRunning,
    hint: "Forever saves on /reload and when you log out; the app looks for a new save every 15 seconds.",
  };
}

export function prefetchIcons(chars) {
  for (const c of chars) prefetch(iconRefs(c.model), c.fileIcons).catch(() => {});
}
