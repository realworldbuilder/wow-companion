// What changed (lib/changes.mjs): a build diff and a hotfix report in a temporary folder, sorted for a level 50 Hunter.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "companion-changes-"));
const now = Date.now();
const iso = (daysAgo) => new Date(now - daysAgo * 86400e3).toISOString();
const write = (name, body) => fs.writeFileSync(path.join(dir, name), JSON.stringify(body));

write("1.60.1.100-1.60.1.200.json", {
  at: iso(2), headlines: [], sets: [], npcAll: ["- a", "- b"],
  classes: {
    Hunter: ["- **Arcane Shot** (8 ranks): value -30%", "- **Warlock Pet Scaling**: gains a new effect", "- NEW **Death Wish** — something", "- **1.60.0 - Item - Tier 1 - Hunter 4P Bonus - AP vs. Beasts**: gains a new effect"],
    Mage: ["- **Frostbolt**: value +5%"],
  },
  items: {
    gear: [
      { id: 1, name: "Mail Helm", changes: ["Stamina 1 → 2"], quality: "Rare", ilvl: 55, slot: "Head", req: 50, classes: [], itemClass: 4, subclass: 3 },
      { id: 2, name: "Plate Helm", changes: ["Stamina 1 → 2"], quality: "Rare", ilvl: 55, slot: "Head", req: 50, classes: [], itemClass: 4, subclass: 4 },
      { id: 3, name: "Worn Old Bow", changes: ["Agility 1 → 2"], quality: "Rare", ilvl: 20, slot: "Ranged", req: 15, classes: [], itemClass: 2, subclass: 2 },
      { id: 4, name: "Paladin Libram", changes: ["x"], quality: "Epic", ilvl: 60, slot: "Relic", req: 55, classes: ["Paladin"], itemClass: 4, subclass: 7 },
      { id: 5, name: "Big Mace", changes: ["x"], quality: "Epic", ilvl: 60, slot: "Two-Hand", req: 55, classes: [], itemClass: 2, subclass: 5 },
    ],
  },
});
write("hotfixes-200-999.json", { at: iso(0.1), fresh: [998, 999], headlines: [], classes: {}, items: { added: [{ id: 6, name: "Leather Spaulders", what: "Epic · ilvl 72 · Shoulder · req 60 — +17 Strength", req: 60, classes: [], itemClass: 4, subclass: 2 }] }, sets: [] });
write("hotfixes-200-new.json", { classes: { Hunter: ["- **Ignored**: the -new file is overwritten every check"] }, items: {} });
write("1.60.1.1-1.60.1.2.json", { at: iso(30), classes: { Hunter: ["- **Too Old**: x"] }, items: {} });

process.env.COMPANION_PATCHES = dir;
const { forCharacter, entries } = await import("../lib/changes.mjs");

const model = {
  character: { class: "Hunter", level: 50 },
  gear: [{ itemId: 3 }],
  actions: { a: { name: "Arcane Shot" } },
  talents: { nodes: [{ name: "Death Wish" }] },
};

test("reads build diffs and hotfix reports from the window, newest first, and skips the -new file", () => {
  const list = entries(14);
  assert.deepEqual(list.map(e => e.id), ["hotfixes-200-999", "1.60.1.100-1.60.1.200"]);
  assert.equal(list[0].title, "Hotfixes, build 200");
  assert.equal(list[1].title, "Patch 100 → 200");
});

test("sorts a build's changes for a level 50 Hunter", () => {
  const out = forCharacter(model, 14);
  const patch = out.entries.find(e => e.kind === "patch");
  const spells = patch.mine.spells;
  assert.deepEqual(spells.map(s => s.name), ["Arcane Shot", "Death Wish", "Tier 1 set, 4 pieces: AP vs. Beasts"]);
  assert.equal(spells[0].tag, "on your bars");
  assert.equal(spells[1].tag, "your talent");
  assert.equal(spells[1].isNew, true);
  assert.equal(spells[2].tag, "set bonus");
  // mail at 40+, the bow he wears however old, no plate, no Paladin relic, no two-hand mace for a Hunter
  assert.deepEqual(patch.mine.items.map(i => i.name), ["Worn Old Bow", "Mail Helm"]);
  assert.equal(patch.mine.items[0].wears, true);
  assert.equal(patch.others.classes.Mage, 1);
  assert.equal(patch.others.items, 3);
  assert.equal(patch.others.npc, 2);
});

test("leather is not for a level 50 Hunter", () => {
  const hot = forCharacter(model, 14).entries.find(e => e.kind === "hotfix");
  assert.equal(hot.mine.count, 0);
  assert.equal(hot.others.items, 1);
});

test("armour follows the level: mail from 40", () => {
  const hot = forCharacter({ ...model, character: { class: "Hunter", level: 52 } }, 14).entries.find(e => e.kind === "hotfix");
  assert.equal(hot.mine.count, 0, "level 52 is mail");
  const young = forCharacter({ ...model, character: { class: "Hunter", level: 30 } }, 14);
  assert.equal(young.entries.find(e => e.kind === "patch").mine.items.find(i => i.name === "Mail Helm"), undefined, "a level 30 hunter cannot wear mail");
});
