// Reads what the addon wrote: CompanionDB from Companion.lua, or RPSpecDB from RPSpec.lua (the same schema; the
// Companion addon is RP Spec's capture renamed). Nothing is executed; the Lua is parsed as data.
import { parseSavedVariables, TornFile } from "./luaparse.mjs";

export { TornFile };
export class LoadError extends Error {}

const LISTS = new Set(["journal", "bars", "buttons", "gear", "nodes", "steps", "priorities", "talents", "habits", "gems", "bonus", "loadouts"]);
function normalize(v, key) {
  if (Array.isArray(v)) return v.map(x => normalize(x));
  if (v && typeof v === "object") {
    if (LISTS.has(key) && Object.keys(v).length === 0) return [];
    const out = {};
    for (const [k, x] of Object.entries(v)) out[k] = normalize(x, k);
    return out;
  }
  return v;
}

// → { source: "Companion"|"RPSpec", characters: [{ key, snapshot, journal, mog, playedTotal }] }
export function loadCharacters(text) {
  if (typeof text !== "string" || !text.trim()) throw new LoadError("nothing to read");
  const vars = parseSavedVariables(text);
  const source = vars.CompanionDB ? "Companion" : vars.RPSpecDB ? "RPSpec" : null;
  const db = source && vars[source + "DB"];
  if (!db || typeof db !== "object") throw new LoadError("no CompanionDB or RPSpecDB in the file");
  const chars = normalize(db.characters || {});
  const out = [];
  for (const [key, c] of Object.entries(chars)) {
    if (c && c.snapshot) out.push({ key, snapshot: c.snapshot, journal: c.journal || [], mog: c.mog, playedTotal: c.playedTotal });
  }
  out.sort((a, b) => (b.snapshot.takenAt || 0) - (a.snapshot.takenAt || 0));
  return { source, characters: out };
}
