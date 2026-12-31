import test from "node:test";
import assert from "node:assert/strict";
import { momentsFor } from "../lib/moments.mjs";

const e = (kind, t, title, more = {}) => ({ kind, t, title, zone: "Dun Morogh", ...more });
const model = {
  character: { level: 10 },
  forever: { zone: "Dun Morogh", subzone: "Kharanos", xp: 340, xpMax: 7600, plan: { title: "Loch Modan" } },
  journal: [
    { day: "Tuesday, December 29, 2026", entries: [
      e("chat", 900, "LF port"), e("learned", 800, "Learned Immolate"), e("learned", 800, "Learned |cff71d5ff|Hspell:1:0|h[Immolate]|h|r"),
      e("level", 700, "Reached level 10"), e("photo", 702, "A picture", { shot: "/shots/a.jpg" }),
      { kind: "quest", title: "2 quests turned in", text: "A, B" }] },
    { day: "Monday, December 28, 2026", entries: [
      e("death", 500, "Died in Dun Morogh", { text: "to Leper Gnome" }), e("death", 400, "Died in Dun Morogh", { text: "to Wendigo" }), e("loot", 300, "Looted Cloth", { quality: "common" })] },
    { day: "Sunday, December 20, 2026", entries: [e("level", 100, "Reached level 2")] },
  ],
};

test("a story runs oldest to newest, one slide per kind, and ends on what is next", () => {
  const m = momentsFor(model, [{ date: "2026-12-28", title: "Chapter 2 — Ironforge", text: "I woke.\n\nMore." }]);
  assert.deepEqual(m.slides.map(s => s.kind), ["death", "chapter", "level", "learned", "quest", "next"]);
  assert.equal(m.slides[0].title, "Died 2 times");
  assert.equal(m.slides[3].title, "Learned Immolate");
  assert.equal(m.slides[1].text, "I woke.");
  assert.match(m.slides[5].text, /7,260 xp to level 11/);
});
test("the headline is the best of the newest day, and a picture belongs to the event it was taken at", () => {
  const m = momentsFor(model);
  assert.equal(m.headline, "Reached level 10");
  assert.equal(m.slides.find(s => s.kind === "level").shot, "/shots/a.jpg");
  assert.ok(!m.slides.some(s => s.kind === "photo"));
});
test("nothing saved, no story", () => {
  assert.equal(momentsFor({ journal: [] }), null);
  assert.equal(momentsFor(null), null);
});
test("slides without a picture draw what they know, and no picture is used twice", () => {
  const at = (kind, t, title, zone, more = {}) => ({ kind, t, title, zone, ...more });
  const long = { ...model,
    forever: { ...model.forever, day: { day: "2026-12-29", seconds: 9300, xp: 3581, kills: 12, turnedIn: 3, deaths: 1, levels: [] } },
    journal: [
      { day: "Tuesday, December 29, 2026", entries: [
        at("level", 700, "Reached level 6", "Loch Modan"), at("level", 600, "Reached level 5", "Wetlands"), at("zone", 500, "Westfall", "Westfall"), at("death", 550, "Died", "Wetlands", { text: "to Murloc" }),
        { kind: "quest", title: "3 quests turned in", text: "A, B, C", names: ["A", "B", "C"], count: 3 }] },
      { day: "Monday, December 28, 2026", entries: [
        at("level", 90, "Reached level 4", "Dun Morogh"), at("level", 80, "Reached level 3", "Dun Morogh"), at("death", 85, "Died", "Dun Morogh", { text: "to Murloc" }), at("death", 86, "Died", "Dun Morogh", { text: "to Wolf" }),
        { kind: "quest", title: "2 quests turned in", text: "D, E", names: ["D", "E"], count: 2 }] },
    ] };
  const { slides } = momentsFor(long), look = l => slides.filter(s => s.look === l);
  assert.deepEqual(look("climb")[0].data.days.map(d => d.levels), [[3, 4], [5, 6]]);
  assert.deepEqual(look("foes")[0].data.bars, [{ name: "Murloc", n: 2 }, { name: "Wolf", n: 1 }]);
  assert.deepEqual(look("route")[0].data.stops.map(s => s.zone), ["Westfall", "Wetlands", "Loch Modan"]);
  assert.equal(look("tally")[0].data.rows[0].value, 3581);
  for (const l of ["climb", "foes", "route", "tally", "quests"]) assert.equal(look(l).length, 1, l);
  assert.deepEqual(look("quests")[0].data.items, ["A", "B", "C"]);   // the fuller of two days
  assert.equal(slides.filter(s => s.figure).length, 1);
  const pictures = slides.flatMap(s => [s.clip || s.shot, s.bg]).filter(Boolean);
  assert.equal(new Set(pictures).size, pictures.length);
});
test("every look a slide can have is drawn, and the page's scripts share no name", async () => {
  const { readFileSync } = await import("node:fs"), { Script } = await import("node:vm");
  const read = f => readFileSync(new URL(`../app/${f}`, import.meta.url), "utf8"), scenes = read("scenes.js");
  for (const look of ["climb", "tally", "route", "foes", "loot", "spells", "bosses", "party", "quests", "page", "next"]) assert.match(scenes, new RegExp(`^  ${look}\\(b, `, "m"), look);
  const files = [...read("index.html").matchAll(/<script src="\/([\w-]+\.js)\?v=/g)].map(m => m[1]);
  new Script(files.map(read).join("\n"));          // a const declared in two files stops the second from loading
});
