// Companion model: a character from the addon (RP Spec schema) → everything the phone shows.
// Borrowed from rp-spec lib/model.js (MIT, William Hussey) with loadouts, chat entries and phone notes added.
// A character from the AddOn → everything the page shows: the keyboard per form and modifier, the spec guide with
// the player's own keys on every step, talents learned and still to take, gear, stats, look and journal.
// Pure data in, pure data out; icons and pictures are filled in by the caller (see icons.js).
import GUIDES from "./guides.json" with { type: "json" };

export const CLASS_COLORS = {
  DEATHKNIGHT: "#c41e3a", DEMONHUNTER: "#a330c9", DRUID: "#ff7c0a", EVOKER: "#33937f", HUNTER: "#aad372",
  MAGE: "#3fc7eb", MONK: "#00ff98", PALADIN: "#f48cba", PRIEST: "#ffffff", ROGUE: "#fff468", SHAMAN: "#0070dd",
  WARLOCK: "#8788ee", WARRIOR: "#c69b6d",
};

export const KEY_ROWS = [
  ["`", "1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "-", "="],
  ["TAB", "Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P", "[", "]"],
  ["CAPSLOCK", "A", "S", "D", "F", "G", "H", "J", "K", "L", ";", "'"],
  ["Z", "X", "C", "V", "B", "N", "M", ",", ".", "/"],
];
const MOVE = { W: "Forward", A: "Strafe", S: "Back", D: "Strafe" };
const KEY_ALIASES = { MINUS: "-", EQUALS: "=", BACKSPACE: "BACKSPACE", SEMICOLON: ";", COMMA: ",", PERIOD: ".", SLASH: "/" };
const MOD_NAMES = { SHIFT: "Shift", CTRL: "Ctrl", ALT: "Alt", META: "Cmd" };
const MOUSE_NAMES = { BUTTON3: "Mouse 3", BUTTON4: "Mouse 4", BUTTON5: "Mouse 5", MOUSEWHEELUP: "Wheel up", MOUSEWHEELDOWN: "Wheel down" };
const QUALITY = ["poor", "common", "uncommon", "rare", "epic", "legendary", "artifact", "heirloom"];
const SLOT_NAMES = {
  head: "Head", neck: "Neck", shoulder: "Shoulder", back: "Back", chest: "Chest", shirt: "Shirt", tabard: "Tabard",
  wrist: "Wrist", hands: "Hands", waist: "Waist", legs: "Legs", feet: "Feet", finger1: "Ring", finger2: "Ring",
  trinket1: "Trinket", trinket2: "Trinket", mainHand: "Main hand", offHand: "Off hand", ranged: "Ranged",
};

export function slugify(s) {
  return String(s || "character").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "character";
}

// "SHIFT-1" → { mod: "shift", key: "1", label: "Shift-1" }
export function parseBinding(raw) {
  if (!raw) return null;
  const parts = String(raw).split("-");
  // the minus key itself ends in an empty part
  let key = parts.pop();
  if (key === "" && parts.length) { parts.pop(); key = "-"; }
  key = KEY_ALIASES[key] || key;
  const mods = parts.map(p => p.toUpperCase()).filter(p => MOD_NAMES[p]);
  const mod = mods.map(m => m.toLowerCase()).join("-");
  const pretty = MOUSE_NAMES[key] || (key.length === 1 ? key.toUpperCase() : key[0] + key.slice(1).toLowerCase());
  const label = [...mods.map(m => MOD_NAMES[m]), pretty].join("-");
  return { mod, key: key.length === 1 ? key.toUpperCase() : key, label, short: pretty };
}

function actionId(a) {
  if (a.kind === "spell") return `spell:${a.id}`;
  if (a.kind === "item") return `item:${a.id}`;
  if (a.kind === "summonmount") return `mount:${a.id}`;
  if (a.kind === "macro") return `macro:${a.name || a.id}`;
  return `${a.kind}:${a.id ?? a.name}`;
}

function sameSpell(a, ref) {
  if (!a) return false;
  if (ref.spell && (a.id === ref.spell || a.spellID === ref.spell)) return a.kind === "spell" || a.kind === "macro";
  return !!ref.name && a.name === ref.name;
}

// The guide's form page first, then the main bar, then every other bar: the same order the AddOn uses.
function keyFor(bars, ref, form) {
  const order = [...bars].sort((x, y) => (y.id === `form${form}`) - (x.id === `form${form}`));
  for (const bar of order) for (const a of bar.buttons) if (a.key && sameSpell(a, ref)) return parseBinding(a.key);
  return null;
}

function layersFrom(snapshot, guide) {
  const bars = snapshot.bars || [];
  const cls = snapshot.character?.classFile;
  const forms = bars.filter(b => /^form\d$/.test(b.id));
  const main = bars.find(b => b.id === "main");
  const others = bars.filter(b => b.id !== "main" && !/^form\d$/.test(b.id));
  const base = [];
  const guideForm = guide?.form ? `form${guide.form}` : null;
  forms.sort((a, b) => (b.id === guideForm) - (a.id === guideForm) || a.id.localeCompare(b.id));
  for (const f of forms) base.push({ id: f.id, label: f.form || f.id, page: f });
  if (main) base.push({ id: "main", label: forms.length ? (cls === "DRUID" ? "Caster Form" : "No form") : "Main bar", page: main });
  if (!base.length) base.push({ id: "main", label: "Main bar", page: { buttons: [] } });

  const layers = [];
  const other = [];
  const mods = new Map();
  const place = (layer, a) => {
    const b = parseBinding(a.key);
    if (!b) return;
    const flat = KEY_ROWS.flat();
    if (!flat.includes(b.key)) { other.push({ binding: b, action: a, layer: layer?.label }); return; }
    if (layer.keys[b.key]) return; // the page's own button wins over a shared bar
    layer.keys[b.key] = { action: actionId(a), binding: b.label };
  };
  for (const l of base) {
    const layer = { id: l.id, label: l.label, mod: "", keys: {} };
    for (const a of l.page.buttons) if (a.key && !parseBinding(a.key).mod) place(layer, a);
    for (const bar of others) for (const a of bar.buttons) if (a.key && !parseBinding(a.key).mod) place(layer, a);
    layers.push(layer);
  }
  // modifier layers come from every bar, shared by all forms
  for (const bar of bars) for (const a of bar.buttons) {
    const b = a.key && parseBinding(a.key);
    if (!b || !b.mod) continue;
    if (!mods.has(b.mod)) {
      const label = b.mod.split("-").map(m => MOD_NAMES[m.toUpperCase()]).join("+");
      mods.set(b.mod, { id: b.mod, label: `${label} bar`, mod: label + "-", keys: {} });
    }
    place(mods.get(b.mod), a);
  }
  for (const m of ["shift", "ctrl", "alt"]) if (mods.has(m)) layers.push(mods.get(m));
  for (const [k, m] of mods) if (!["shift", "ctrl", "alt"].includes(k)) layers.push(m);
  // dedupe the "other" list (shared bars are visited once per form)
  const seen = new Set();
  const otherBinds = other.filter(o => { const k = o.binding.label; if (seen.has(k)) return false; seen.add(k); return true; })
    .map(o => ({ binding: o.binding.label, action: actionId(o.action) }));
  // how much of the keyboard to draw: up to the furthest key used in each row, at least the left hand
  const used = new Set(layers.flatMap(l => Object.keys(l.keys)));
  const rows = KEY_ROWS.map((row, i) => {
    let last = [7, 6, 6, 4][i]; // 1-6, Q-T, A-G, Z-V: the left hand
    row.forEach((k, j) => { if (used.has(k)) last = Math.max(last, j + 1); });
    return row.slice(0, last).filter(k => !["TAB", "CAPSLOCK", "`"].includes(k) || used.has(k));
  });
  return { layers, rows, otherBinds };
}

function roleMap(guide) {
  const roles = {};
  for (const step of guide?.opener?.steps || []) roles[step.name] = roles[step.name] || "rotation";
  for (const list of guide?.priorities || []) {
    for (const step of list.steps || []) {
      if (!roles[step.name] || list.kind === "defensive") roles[step.name] = list.kind === "defensive" ? "defensive" : "rotation";
    }
  }
  return roles;
}

function actionsFrom(snapshot, guide) {
  const roles = roleMap(guide);
  const tips = {};
  for (const list of guide?.priorities || []) for (const s of list.steps || []) if (s.when && !tips[s.name]) tips[s.name] = s.when;
  const actions = {};
  for (const bar of snapshot.bars || []) {
    for (const a of bar.buttons) {
      const id = actionId(a);
      const b = parseBinding(a.key);
      const where = bar.form ? ` (${bar.form})` : "";
      const entry = actions[id] || (actions[id] = {
        id, kind: a.kind === "summonmount" ? "mount" : a.kind, name: a.name || "Unknown", desc: a.desc || "",
        spellId: a.kind === "spell" ? a.id : a.spellID, itemId: a.kind === "item" ? a.id : undefined,
        mountSpell: a.kind === "summonmount" ? a.spellID : undefined, body: a.body, quality: a.quality,
        role: roles[a.name] || (a.kind === "spell" ? "spell" : "item"), tip: tips[a.name] || "", keys: [],
      });
      if (b) {
        const label = b.label + (b.mod ? "" : where);
        if (!entry.keys.includes(label)) entry.keys.push(label);
      }
    }
  }
  return actions;
}

function guideFrom(snapshot, guide, learned) {
  if (!guide) return null;
  const bars = snapshot.bars || [];
  const step = s => {
    const key = keyFor(bars, s, guide.form);
    return { name: s.name, spellId: s.spell, when: s.when || "", key: key?.label || null, keyShort: key?.short || null };
  };
  const talents = (guide.talents || []).map(t => ({ name: t.name, tree: t.tree, why: t.why, spellId: t.spell, learned: learned.has(t.name) }));
  let marked = 0;
  for (const t of talents) if (!t.learned) t.status = marked++ === 0 ? "next" : "later";
  return {
    title: guide.title, summary: guide.summary, patch: guide.patch, updated: guide.updated, hero: guide.hero,
    opener: guide.opener ? { note: guide.opener.note, steps: (guide.opener.steps || []).map(step) } : null,
    priorities: (guide.priorities || []).map(l => ({ title: l.title, kind: l.kind || "", steps: (l.steps || []).map(step) })),
    talents, habits: guide.habits || [],
    unbound: (guide.priorities || []).flatMap(l => l.steps || []).map(step).filter(s => !s.key).map(s => s.name)
      .filter((n, i, all) => all.indexOf(n) === i),
  };
}

function talentsFrom(snapshot) {
  const t = snapshot.talents;
  if (!t) return null;
  const nodes = (t.nodes || []).map(n => ({
    name: n.name, spellId: n.spellID, rank: n.rank, maxRank: n.maxRank, kind: n.kind || "spec", desc: n.desc || "",
  }));
  const order = { hero: 0, spec: 1, class: 2 };
  nodes.sort((a, b) => order[a.kind] - order[b.kind] || a.name.localeCompare(b.name));
  const calc = str => str ? `https://www.wowhead.com/talent-calc/blizzard/${encodeURIComponent(str)}` : null;
  const loadouts = (Array.isArray(t.loadouts) ? t.loadouts : []).map(l => ({
    configID: l.configID, name: l.name || "Loadout", spec: l.spec || "", specID: l.specID,
    importString: l.importString || null, active: !!l.active, calcUrl: calc(l.importString),
  }));
  return {
    loadout: t.loadout || null, hero: t.hero || null, importString: t.importString || null,
    calcUrl: calc(t.importString),
    nodes, loadouts,
  };
}

function gearFrom(snapshot) {
  return (snapshot.gear || []).map(g => {
    const params = [];
    if (g.bonus?.length) params.push(`bonus=${g.bonus.join(":")}`);
    if (g.ilvl) params.push(`ilvl=${g.ilvl}`);
    return {
      slot: g.slot, slotName: SLOT_NAMES[g.slot] || g.slot, itemId: g.id, name: g.name || `Item ${g.id}`, ilvl: g.ilvl,
      quality: QUALITY[g.quality ?? 1] || "common",
      href: `https://www.wowhead.com/item=${g.id}${params.length ? "?" + params.join("&") : ""}`,
    };
  });
}

// Retail's season and week (addon Progress.lua) → the week page. Everything stays optional: an older snapshot has none.
const VAULT_ROWS = [["raid", "Raids"], ["dungeon", "Dungeons"], ["world", "Delves and world"]];
const list = v => (Array.isArray(v) ? v : []);
function progressFrom(snapshot) {
  const p = snapshot.progress;
  if (!p) return null;
  const vault = VAULT_ROWS.map(([kind, title]) => {
    const slots = list(p.vault).filter(v => v.kind === kind && v.need).sort((a, b) => a.need - b.need)
      .map(v => ({ need: v.need, have: Math.min(v.have || 0, v.need), done: (v.have || 0) >= v.need, ilvl: v.ilvl || null }));
    return { kind, title, have: Math.max(0, ...list(p.vault).filter(v => v.kind === kind).map(v => v.have || 0)), slots };
  }).filter(r => r.slots.length);
  const maps = list(p.mplus?.maps).slice().sort((a, b) => (b.level || 0) - (a.level || 0) || a.name.localeCompare(b.name));
  return {
    at: p.at || null, resetAt: p.resetAt || null, maxLevel: p.maxLevel || null,
    xp: p.xp ?? null, xpMax: p.xpMax || null, rested: p.rested || 0, money: p.money ?? null,
    zone: p.zone || null, subzone: p.subzone || null, hearth: p.hearth || null,
    vault, vaultReady: !!p.vaultReady,
    mplus: p.mplus ? { score: p.mplus.score || 0, key: p.mplus.key || null, maps } : null,
    lockouts: list(p.lockouts).map(l => ({ ...l, bosses: list(l.bosses) })),
    renown: list(p.renown).slice().sort((a, b) => !!a.locked - !!b.locked || (b.level || 0) - (a.level || 0) || (a.order || 0) - (b.order || 0)),
    currencies: list(p.currencies), currenciesHidden: p.currenciesHidden || 0,
    professions: list(p.professions),
    quests: list(p.quests).map(q => ({ ...q, goals: list(q.goals) })), questCount: p.questCount || list(p.quests).length,
    collections: p.collections || null,
  };
}

const DAY = { weekday: "long", month: "long", day: "numeric", year: "numeric" };

function journalLine(e) {
  switch (e.kind) {
    case "level": return { title: `Reached level ${e.level}`, icon: "level" };
    case "zone": return { title: `First steps in ${e.zone || "a new zone"}`, icon: "zone" };
    case "achievement": return { title: e.name || "An achievement", text: e.desc || "", icon: "achievement" };
    case "boss": return { title: `Defeated ${e.name || "a boss"}`, text: e.difficulty || "", icon: "boss" };
    case "death": return { title: `Died in ${e.zone || "the wild"}`, text: e.killer ? `to ${e.killer}` : "", icon: "death" };
    // Forever (the Rambleon add-on's events, lib/foreverchar.mjs)
    case "dungeon": return { title: `Into ${e.name || "a dungeon"}`, icon: "dungeon" };
    case "flightpath": return { title: `New flight path: ${e.name || "?"}`, icon: "flight" };
    case "hearth": return { title: `Hearth set to ${e.name || "an inn"}`, icon: "hearth" };
    case "learned": return { title: `Learned ${e.name || "something new"}`, icon: "spec" };
    case "travel": return { title: `Sailed ${e.name || ""}`.trim(), icon: "flight" };
    case "loot": return { title: `Looted ${e.name || "an item"}`, icon: "loot", quality: QUALITY[e.quality] || "rare" };
    case "group": return { title: `Grouped with ${e.name || "someone"}`, text: e.text || "", icon: "group" };
    case "mount": return { title: `New mount: ${e.name || "a mount"}`, icon: "mount" };
    case "note": return { title: e.text || "", icon: "note", quote: true };
    case "mark": return { title: e.text || `A moment in ${e.zone || "Azeroth"}`, icon: "mark", quote: !!e.text };
    case "photo": return { title: `A picture in ${e.zone || "Azeroth"}`, icon: "photo" };
    case "spec": return { title: `Switched to ${e.name || "a new spec"}`, icon: "spec" };
    case "chat": return { title: e.text || "", icon: "chat", quote: true, speaker: e.speaker || "", channel: e.channel || "say", self: !!e.self };
    default: return { title: e.kind, icon: "note" };
  }
}

function journalFrom(journal, shots, clipFor, timeZone) {
  const fmtDay = new Intl.DateTimeFormat("en-US", { ...DAY, timeZone });
  const fmtTime = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone });
  const days = new Map();
  // newest first; moments in the same second keep the order they happened in, reversed
  const ordered = journal.map((e, i) => [e, i]).sort((a, b) => (b[0].t || 0) - (a[0].t || 0) || b[1] - a[1]).map(x => x[0]);
  for (const e of ordered) {
    const d = new Date((e.t || 0) * 1000);
    const day = fmtDay.format(d);
    if (!days.has(day)) days.set(day, { day, entries: [], quests: [] });
    const bucket = days.get(day);
    if (e.kind === "quest") { bucket.quests.push(e.name); continue; }
    const line = journalLine(e);
    bucket.entries.push({
      ...line, kind: e.kind, time: fmtTime.format(d), zone: e.zone || "", level: e.level, t: e.t || 0,
      source: e.source || "game",
      shot: e.shot && shots?.[e.shot] ? shots[e.shot] : null, shotStamp: e.shot || null,
      clip: clipFor?.(e) || undefined,
      ...(e.kind === "loot" && e.id ? { itemId: e.id } : e.kind === "learned" && e.id ? { spellId: e.id } : {}),   // its icon
    });
  }
  return [...days.values()].map(d => {
    if (d.quests.length) {
      const named = d.quests.filter(Boolean);
      d.entries.push({
        kind: "quest", icon: "quest", time: "", title: `${d.quests.length} quest${d.quests.length > 1 ? "s" : ""} turned in`,
        text: named.length ? named.slice(0, 4).join(", ") + (named.length > 4 ? `, and ${named.length - 4} more` : "") : "",
        names: named.slice(0, 8), count: d.quests.length,
      });
    }
    delete d.quests;
    return d;
  }).filter(d => d.entries.length);
}

// clipFor: (entry) → url of its video, if there is one (lib/clips.mjs).
// shots: { "MMDDYY_HHMMSS": url } for pictures the player gave the page. options.timeZone formats the journal.
export function buildModel(entry, { portrait = null, shots = {}, clipFor, timeZone, generatedAt = Date.now() } = {}) {
  const snap = entry.snapshot;
  const c = snap.character || {};
  // the guide travels with the snapshot; until the game has re-saved with a new guide file, the server's own copy fills in
  const guide = snap.guide || GUIDES[String(c.spec?.id)] || null;
  const talents = talentsFrom(snap);
  const learned = new Set((talents?.nodes || []).map(n => n.name));
  const { layers, rows, otherBinds } = layersFrom(snap, guide);
  const color = CLASS_COLORS[c.classFile] || "#ffd100";
  const specLine = [c.spec?.name, c.class].filter(Boolean).join(" ");
  const raceLine = [c.level ? `Level ${c.level}` : "", c.race, specLine].filter(Boolean).join(" ");
  const name = c.name || entry.key || "Adventurer";
  return {
    formatVersion: 1,
    meta: {
      slug: slugify(`${name}-${c.realm || ""}`), title: `${name} · ${specLine || "Adventurer"}`,
      description: `${raceLine}${c.realm ? " of " + c.realm : ""}. Keybinds, spec guide, talents, gear and journal.`,
      color, generatedAt, takenAt: snap.takenAt || null, addonVersion: snap.addonVersion || null,
    },
    character: {
      name, realm: c.realm || "", level: c.level, race: c.race, class: c.class, classFile: c.classFile,
      spec: c.spec?.name || null, role: c.spec?.role || null, faction: c.faction, guild: c.guild || null,
      title: c.title || null, ilvl: c.ilvlEquipped ?? c.ilvl, achievementPoints: c.achievementPoints,
      mounts: c.mounts, line: raceLine, hero: talents?.hero || null,
      played: entry.playedTotal || null,
    },
    stats: snap.stats || {},
    keyboard: { rows, layers, move: MOVE, other: otherBinds },
    actions: actionsFrom(snap, guide),
    guide: guideFrom(snap, guide, learned),
    talents,
    gear: gearFrom(snap),
    progress: progressFrom(snap),
    journal: journalFrom(entry.journal || [], shots, clipFor, timeZone),
    mog: entry.mog?.code ? { code: entry.mog.code } : null,
    portrait,
    icons: {},
  };
}

// Every spell and item the page shows, for the icon lookup.
export function iconRefs(model) {
  const spells = new Set(), items = new Set();
  for (const a of Object.values(model.actions)) {
    if (a.spellId) spells.add(a.spellId);
    else if (a.mountSpell) spells.add(a.mountSpell);
    else if (a.itemId) items.add(a.itemId);
  }
  for (const n of model.talents?.nodes || []) if (n.spellId) spells.add(n.spellId);
  for (const s of [...(model.guide?.opener?.steps || []), ...(model.guide?.priorities || []).flatMap(l => l.steps)]) {
    if (s.spellId) spells.add(s.spellId);
  }
  for (const t of model.guide?.talents || []) if (t.spellId) spells.add(t.spellId);
  for (const g of model.gear) items.add(g.itemId);
  return { spells: [...spells], items: [...items] };
}

// fileDataIDs the addon saw, for icons the icon CDN does not know: { "spell:5221": 136231, "item:193751": 4095090 }
export function fileIconsFrom(snapshot) {
  const out = {};
  for (const g of snapshot.gear || []) if (g.id && g.icon) out[`item:${g.id}`] = g.icon;
  for (const n of snapshot.talents?.nodes || []) if (n.spellID && n.icon) out[`spell:${n.spellID}`] = n.icon;
  for (const bar of snapshot.bars || []) for (const a of bar.buttons || []) {
    if (!a.icon) continue;
    if (a.kind === "spell" && a.id) out[`spell:${a.id}`] = a.icon;
    else if (a.kind === "item" && a.id) out[`item:${a.id}`] = a.icon;
    else if (a.spellID) out[`spell:${a.spellID}`] = a.icon;
  }
  return out;
}
