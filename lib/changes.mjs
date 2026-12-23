// What changed: the newest Forever client builds and hotfixes, sorted for one character. The data comes from a
// patch watcher that diffs each client build and decodes the hotfix cache (the Forever Guide project's
// tools/patchwatch.mjs); this only reads the JSON it leaves in COMPANION_PATCHES:
//   <from>-<to>.json                 one client build against the one before it
//   hotfixes-<build>-<push>.json     one report of hotfix pushes new since the last check
// (hotfixes-<build>.json covers a build's whole life and hotfixes-<build>-new.json is overwritten every check, so
// neither is read.) Off when COMPANION_PATCHES is unset.
import fs from "node:fs";
import path from "node:path";

const DIR = process.env.COMPANION_PATCHES || "";
const DAYS = Number(process.env.COMPANION_CHANGES_DAYS || 14);
// where the watcher's full reports are served, if anywhere: <base>/<from>-<to>.html, <base>/hotfixes-<build>-<push>.html
const PAGES = (process.env.COMPANION_PATCHES_URL || "").replace(/\/$/, "");
export const on = !!DIR && fs.existsSync(DIR);

const BUILD = /^(\d+\.\d+\.\d+\.(\d+))-(\d+\.\d+\.\d+\.(\d+))\.json$/;
const PUSHES = /^hotfixes-(\d+)-(\d+)\.json$/;
const CLASSES = ["Warrior", "Paladin", "Hunter", "Rogue", "Priest", "Shaman", "Mage", "Warlock", "Druid"];

// What each class can wear and wield, by the classic rules (Forever's own may differ; a miss only moves an item
// from "for you" to "everything else"). Armour: the best type, with the level it is learned at.
const ARMOR = { 1: "Cloth", 2: "Leather", 3: "Mail", 4: "Plate", 6: "Shield" };
const BEST_ARMOR = {
  Warrior: [[40, 4], [1, 3]], Paladin: [[40, 4], [1, 3]], Hunter: [[40, 3], [1, 2]], Shaman: [[40, 3], [1, 2]],
  Rogue: [[1, 2]], Druid: [[1, 2]], Priest: [[1, 1]], Mage: [[1, 1]], Warlock: [[1, 1]],
};
const SHIELD = new Set(["Warrior", "Paladin", "Shaman"]);
// weapon subclasses: 0 axe, 1 two-hand axe, 2 bow, 3 gun, 4 mace, 5 two-hand mace, 6 polearm, 7 sword,
// 8 two-hand sword, 10 staff, 13 fist, 15 dagger, 16 thrown, 18 crossbow, 19 wand; 14 misc and 20 fishing pole are anyone's
const WEAPONS = {
  Warrior: [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 13, 15, 16, 18], Paladin: [0, 1, 4, 5, 6, 7, 8],
  Hunter: [0, 1, 2, 3, 6, 7, 8, 10, 13, 15, 16, 18], Rogue: [2, 3, 4, 7, 13, 15, 16, 18],
  Priest: [4, 10, 15, 19], Shaman: [0, 1, 4, 5, 10, 13, 15], Mage: [7, 10, 15, 19], Warlock: [7, 10, 15, 19],
  Druid: [4, 5, 10, 13, 15],
};
const LEVELS_BELOW = 5, LEVELS_ABOVE = 10;   // gear "for you": required level from 5 under to 10 over yours

const cache = new Map();   // file → { mtimeMs, entry }

function read(file) {
  const full = path.join(DIR, file);
  const st = fs.statSync(full);
  const hit = cache.get(file);
  if (hit && hit.mtimeMs === st.mtimeMs) return hit.entry;
  let j;
  try { j = JSON.parse(fs.readFileSync(full, "utf8")); } catch { return null; }   // caught mid-write: next time
  let m, entry;
  if ((m = BUILD.exec(file))) {
    entry = { id: file.replace(/\.json$/, ""), kind: "patch", title: `Patch ${m[2]} → ${m[4]}`, build: Number(m[4]), at: j.at || st.mtime.toISOString() };
  } else if ((m = PUSHES.exec(file))) {
    const n = j.fresh?.length || 0;
    entry = { id: file.replace(/\.json$/, ""), kind: "hotfix", title: `Hotfix${n > 1 ? "es" : ""}, build ${m[1]}`, pushes: n, build: Number(m[1]), at: j.at || st.mtime.toISOString() };
  } else return null;
  entry.page = PAGES ? `${PAGES}/${entry.id}.html` : null;
  entry.headlines = (j.headlines || []).map(h => h.replace(/\*\*/g, ""));
  entry.classes = j.classes || {};
  entry.items = [...(j.items?.added || []).map(x => ({ ...x, change: "new" })), ...(j.items?.gear || []).map(x => ({ ...x, change: "changed" }))];
  entry.sets = j.sets || [];
  entry.npc = (j.npcAll || j.npc || []).length;
  cache.set(file, { mtimeMs: st.mtimeMs, entry });
  return entry;
}

/** Every build and hotfix report from the last DAYS days, newest first. */
export function entries(days = DAYS) {
  if (!on) return [];
  const since = Date.now() - days * 86400e3;
  const out = [];
  for (const f of fs.readdirSync(DIR)) {
    if (!BUILD.test(f) && !PUSHES.test(f)) continue;
    const e = read(f);
    if (e && Date.parse(e.at) >= since) out.push(e);
  }
  return out.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

// "- **Name** (3 ranks): what changed" or "- NEW **Name** — what it does"
const LINE = /^- (NEW )?\*\*(.+?)\*\*(?: \((\d+) ranks\))?(?::| —) ?(.*)$/;
const SET = /^\d+\.\d+\.\d+ - Item - (Tier \d+) - .*?(\d)P Bonus - (.+)$/;

function spellLine(raw, mine) {
  const m = LINE.exec(raw);
  if (!m) return { name: null, text: raw.replace(/^- /, ""), isNew: false, tag: null };
  let [, isNew, name, ranks, text] = m;
  const set = SET.exec(name);
  const shown = set ? `${set[1]} set, ${set[2]} pieces: ${set[3]}` : name;
  const tag = mine.bars.has(name) ? "on your bars" : mine.talents.has(name) ? "your talent" : set ? "set bonus" : null;
  return { name: shown, ranks: ranks ? Number(ranks) : null, text, isNew: !!isNew, tag };
}

function wearable(item, cls, level) {
  if (item.classes?.length && !item.classes.includes(cls)) return false;
  if (item.itemClass === 4) {
    if (item.slot === "Back" || item.subclass === 0) return true;          // cloaks, rings, necks, trinkets, held in off-hand
    if (item.subclass === 6) return SHIELD.has(cls);
    const best = (BEST_ARMOR[cls] || []).find(([lvl]) => level >= lvl)?.[1];
    return item.subclass === best;
  }
  if (item.itemClass === 2) return [14, 20].includes(item.subclass) || (WEAPONS[cls] || []).includes(item.subclass);
  return false;
}

// older reports carry only the "what" line: "Epic · ilvl 98 · Legs · req 60 · Paladin — +17 Stamina…"
function fieldsFromWhat(item) {
  if (item.req !== undefined) return item;
  if (!item.what) return { ...item, req: null, classes: [], itemClass: null };   // an old "gear changed" row: only the changes
  const head = item.what.split(" — ")[0].split(" · ");
  const req = head.find(b => /^req \d+$/.test(b));
  const classes = head.find(b => b.split("/").every(x => CLASSES.includes(x)));
  return { ...item, req: req ? Number(req.slice(4)) : null, classes: classes ? classes.split("/") : [], itemClass: null };
}

/**
 * What one character should read: their class's spell changes (marked when the spell is on their bars or among
 * their talents), gear they wear or could wear soon, and a count of everything else.
 */
export function forCharacter(model, days = DAYS) {
  const ch = model?.character || {};
  const cls = ch.class, level = ch.level || 1;
  const worn = new Set((model?.gear || []).map(g => g.itemId).filter(Boolean));
  const mine = {
    bars: new Set(Object.values(model?.actions || {}).map(a => a.name).filter(Boolean)),
    talents: new Set((model?.talents?.nodes || []).map(n => n.name).filter(Boolean)),
  };
  const list = entries(days).map(e => {
    const spells = (e.classes[cls] || [])
      .map(l => spellLine(l, mine))
      // the watcher files a few shared spells under the wrong class ("Warlock Pet Scaling" under Hunter)
      .filter(s => !CLASSES.some(c => c !== cls && s.name?.startsWith(`${c} `)));
    const order = { "on your bars": 0, "your talent": 1 };
    spells.sort((a, b) => (order[a.tag] ?? 2) - (order[b.tag] ?? 2));
    const items = [], skipped = [];
    for (const raw of e.items) {
      const it = fieldsFromWhat(raw);
      const wears = worn.has(it.id);
      const near = it.req != null && it.req >= level - LEVELS_BELOW && it.req <= level + LEVELS_ABOVE;
      // without the item's type (older reports) the level and class are all there is to go by
      const fits = it.itemClass == null ? (!it.classes.length || it.classes.includes(cls)) : wearable(it, cls, level);
      if (wears || (near && fits)) items.push({ id: it.id, name: it.name, change: it.change, quality: it.quality || null, slot: it.slot || null, req: it.req, ilvl: it.ilvl || null,
        armor: it.itemClass === 4 ? ARMOR[it.subclass] || null : null, text: it.change === "new" ? (it.what || "").split(" — ")[1] || it.what || "" : (it.changes || []).join(", "), wears });
      else skipped.push(it);
    }
    items.sort((a, b) => (b.wears - a.wears) || (a.req ?? 99) - (b.req ?? 99));
    const others = Object.fromEntries(Object.entries(e.classes).filter(([c]) => c !== cls).map(([c, l]) => [c, l.length]));
    return {
      id: e.id, kind: e.kind, title: e.title, at: e.at, build: e.build, page: e.page, headlines: e.headlines,
      mine: { spells, items, count: spells.length + items.length },
      others: { classes: others, items: skipped.length, npc: e.npc, sets: e.sets.length },
    };
  });
  return { on, days, class: cls, level, entries: list };
}
