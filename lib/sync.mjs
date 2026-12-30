// The loop: every 15 s ask the game folder (lib/source.mjs: this computer, or a Mac over ssh) whether the addon's file
// changed, read it when it did, copy new screenshots, and rebuild the phone's models. Survives the game machine
// sleeping (timeouts, backoff) and a restart (the last file and shots are kept in data/).
import fs from "node:fs";
import path from "node:path";
import { source } from "./source.mjs";
import { loadCharacters, TornFile, LoadError } from "./load.mjs";
import { buildModel, fileIconsFrom } from "./model.mjs";
import { clipFor } from "./clips.mjs";
import { matchShots, journalStamps } from "./shots.mjs";
import { notesFor } from "./notes.mjs";
import { DATA as DATA_ROOT } from "./paths.mjs";

const DATA = DATA_ROOT;
const SHOTS = path.join(DATA, "shots");
const SV_COPY = path.join(DATA, "SavedVariables.lua");
const STATE = path.join(DATA, "state.json");
const TZ = process.env.COMPANION_TZ || "America/New_York";
const EVERY = Number(process.env.COMPANION_EVERY || 15000);
const SHOT = /^WoWScrnShot_\d{6}_\d{6}\.(jpe?g|png)$/i;

export const state = { syncedAt: null, checkedAt: null, fileMtime: null, file: null, source: null, macReachable: null, lastError: null, failures: 0 };
export const characters = new Map(); // key → { entry, model, fileIcons, hero }
let entries = [];
let hooks = [];
export function onChange(fn) { hooks.push(fn); }

fs.mkdirSync(SHOTS, { recursive: true });

function localShots() {
  return fs.readdirSync(SHOTS).filter(f => SHOT.test(f));
}

function heroOf(entry, shots) {
  const photos = (entry.journal || []).filter(e => e.kind === "photo" && e.shot && shots[e.shot]).sort((a, b) => (b.t || 0) - (a.t || 0));
  return photos.length ? shots[photos[0].shot] : null;
}

export function rebuild() {
  const files = localShots();
  for (const entry of entries) {
    const journal = [...(entry.journal || []), ...notesFor(entry.key)];
    const matched = matchShots(journalStamps(journal), files);
    const shots = {};
    for (const [stamp, file] of Object.entries(matched)) shots[stamp] = `/shots/${encodeURIComponent(file)}`;
    const portrait = entry.mog?.code ? `/portrait/${encodeURIComponent(entry.key)}.png` : null;
    const model = buildModel({ ...entry, journal }, { portrait, shots, clipFor, timeZone: TZ });
    const hero = heroOf({ ...entry, journal }, shots) || portrait;
    characters.set(entry.key, { entry, model, fileIcons: fileIconsFrom(entry.snapshot), hero, portrait });
  }
  for (const fn of hooks) { try { fn(); } catch (e) { console.error("hook", e.message); } }
}

function adopt(text) {
  const loaded = loadCharacters(text);
  entries = loaded.characters;
  state.source = loaded.source;
  rebuild();
}

// Serve what we had before the MacBook answers.
try {
  if (fs.existsSync(SV_COPY)) {
    adopt(fs.readFileSync(SV_COPY, "utf8"));
    Object.assign(state, JSON.parse(fs.readFileSync(STATE, "utf8")), { macReachable: null, failures: 0 });
    console.log(`altstar: loaded ${entries.length} character(s) from the last sync (${state.source})`);
  }
} catch (e) { console.error("altstar: could not load the saved copy:", e.message); }

function saveState() {
  fs.writeFileSync(STATE, JSON.stringify({ syncedAt: state.syncedAt, fileMtime: state.fileMtime, file: state.file, source: state.source }));
}

async function pullShots() {
  const have = new Set(localShots());
  const wanted = (await source.listShots()).filter(f => !have.has(f));
  for (const f of wanted.slice(-20)) {
    const buf = await source.readShot(f);
    if (buf.length > 1000) fs.writeFileSync(path.join(SHOTS, f), buf);
  }
  return wanted.length;
}

export async function tick() {
  state.checkedAt = Date.now();
  try {
    const found = await source.find();
    state.macReachable = true;
    state.failures = 0;
    state.lastError = null;
    let changed = false;
    if (found && (found.mtime !== state.fileMtime || found.file !== state.file)) {
      const text = await source.readText(found.file);
      try {
        adopt(text);
        fs.writeFileSync(SV_COPY, text);
        state.fileMtime = found.mtime;
        state.file = found.file;
        state.syncedAt = Date.now();
        saveState();
        changed = true;
        console.log(`altstar: ${state.source} file changed (${entries.length} character(s))`);
      } catch (e) {
        if (e instanceof TornFile) console.log("altstar: file mid-write, retrying next tick");
        else if (e instanceof LoadError) state.lastError = e.message;
        else throw e;
      }
    } else if (!found) {
      state.lastError = "no Altstar.lua yet: log in with the addon on, then type /altstar save";
    }
    const newShots = await pullShots();
    if (newShots) rebuild();
    if (!changed && found) state.syncedAt = state.syncedAt || Date.now();
  } catch (e) {
    state.macReachable = false;
    state.failures += 1;
    state.lastError = e.message;
    if (state.failures <= 3 || state.failures % 20 === 0) console.log(`altstar: ${e.message}`);
  }
}

export function start() {
  const loop = async () => {
    await tick();
    setTimeout(loop, state.failures >= 3 ? EVERY * 4 : EVERY);
  };
  loop();
}

export function syncInfo() {
  return {
    syncedAt: state.syncedAt, checkedAt: state.checkedAt, fileMtime: state.fileMtime, source: state.source,
    macReachable: state.macReachable, lastError: state.lastError, mode: source.mode, where: source.where,
    hint: "In game, type /altstar save (or /reload) to push the latest.",
  };
}
