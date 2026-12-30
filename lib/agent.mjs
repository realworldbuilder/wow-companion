// The character for an AI agent: the phone's model cut down to what a model needs to reason about it, without icons,
// URLs to our own server or layout. Sections can be asked for one at a time to keep the context small.
import fs from "node:fs";
import { source } from "./source.mjs";
import { loadCharacters } from "./load.mjs";
import { buildModel } from "./model.mjs";

export const SECTIONS = ["character", "stats", "gear", "talents", "keybinds", "guide", "progress", "journal"];

export async function readCharacters({ file } = {}) {
  let text, from;
  file ||= process.env.COMPANION_FILE;
  if (file) { text = fs.readFileSync(file, "utf8"); from = file; }
  else {
    const found = await source.find();
    if (!found) throw new Error(`no Companion.lua under ${source.where}. Install the addon, log in, type /companion save.`);
    text = await source.readText(found.file); from = found.file;
  }
  const { characters } = loadCharacters(text);
  const tz = process.env.COMPANION_TZ || Intl.DateTimeFormat().resolvedOptions().timeZone;
  return { from, characters: characters.map(e => ({ key: e.key, model: buildModel(e, { timeZone: tz }) })) };
}

export function pick(chars, name) {
  if (!chars.length) return null;
  if (!name) return chars[0];
  const n = name.toLowerCase();
  return chars.find(c => c.key.toLowerCase() === n) || chars.find(c => c.model.character.name.toLowerCase() === n)
    || chars.find(c => c.key.toLowerCase().startsWith(n)) || null;
}

export function listing(chars) {
  return chars.map(({ key, model: m }) => ({
    key, name: m.character.name, realm: m.character.realm, line: m.character.line, ilvl: m.character.ilvl,
    snapshotAt: m.meta.takenAt ? new Date(m.meta.takenAt * 1000).toISOString() : null,
  }));
}

const clean = s => (typeof s === "string" ? s.replace(/\r\n/g, "\n").replace(/\|c[0-9a-f]{8}|\|r/gi, "").trim() : s);

function keybinds(m) {
  const out = {};
  for (const layer of m.keyboard.layers || []) {
    const keys = {};
    for (const [key, k] of Object.entries(layer.keys || {})) {
      const a = m.actions[k.action];
      keys[`${layer.mod || ""}${key}`] = a?.name || k.action;
    }
    if (Object.keys(keys).length) out[layer.label] = keys;
  }
  return out;
}

export function agentView(m, sections = SECTIONS, { days = 3 } = {}) {
  const want = new Set(sections);
  const v = {};
  if (want.has("character")) v.character = { ...m.character, snapshotAt: m.meta.takenAt ? new Date(m.meta.takenAt * 1000).toISOString() : null, mogCode: m.mog?.code || null };
  if (want.has("stats")) v.stats = m.stats;
  if (want.has("gear")) v.gear = (m.gear || []).map(g => ({ slot: g.slotName, name: g.name, ilvl: g.ilvl, quality: g.quality, itemId: g.itemId, wowhead: g.href }));
  if (want.has("talents") && m.talents) {
    const t = m.talents;
    v.talents = {
      loadout: t.loadout, heroTree: t.hero, importString: t.importString, wowheadCalculator: t.calcUrl,
      taken: (t.nodes || []).map(n => ({ name: n.name, rank: `${n.rank}/${n.maxRank}`, tree: n.kind, text: clean(n.desc) })),
      savedLoadouts: (t.loadouts || []).map(l => ({ spec: l.spec, name: l.name, importString: l.importString, active: !!l.active })),
    };
  }
  if (want.has("keybinds")) {
    v.keybinds = keybinds(m);
    v.abilities = Object.values(m.actions || {}).filter(a => a.kind === "spell").map(a => ({ name: a.name, keys: a.keys || [], text: clean(a.desc) }));
  }
  if (want.has("guide") && m.guide) {
    const g = m.guide;
    v.guide = {
      title: g.title, summary: g.summary, patch: g.patch,
      opener: g.opener?.steps?.map(s => `${s.key || "UNBOUND"}: ${s.name}${s.when ? " — " + s.when : ""}`),
      priorities: (g.priorities || []).map(p => ({ title: p.title, steps: p.steps.map(s => `${s.key || "UNBOUND"}: ${s.name}${s.when ? " — " + s.when : ""}`) })),
      talentsToLearn: (g.talents || []).filter(t => !t.learned).map(t => ({ name: t.name, why: t.why, status: t.status })),
      habits: g.habits,
      notOnAKey: g.unbound,
    };
  }
  if (want.has("progress") && m.progress) {
    const p = m.progress, day = t => (t ? new Date(t * 1000).toISOString() : null);
    v.progress = {
      ...p, at: day(p.at), resetAt: day(p.resetAt), thisWeek: !p.resetAt || p.resetAt * 1000 > Date.now(),
      lockouts: p.lockouts.map(l => ({ ...l, resetAt: day(l.resetAt) })),
      currencies: p.currencies.map(({ icon, quality, ...c }) => c),
      mplus: p.mplus && { ...p.mplus, maps: p.mplus.maps.map(({ icon, ...x }) => x) },
    };
  }
  if (want.has("journal")) {
    v.journal = (m.journal || []).slice(0, days).map(d => ({
      day: d.day, entries: d.entries.map(e => [e.time, e.kind, e.title, e.text].filter(Boolean).join(" · ")),
    }));
  }
  return v;
}
