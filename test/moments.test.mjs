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
test("a moment's own picture is its slide, and a new mount gets one", () => {
  const day = entries => ({ character: { level: 23 }, journal: [{ day: "Tuesday, December 29, 2026", entries }] });
  const m = momentsFor(day([e("mount", 900, "New mount: Golden Gryphon", { shot: "/shots/m.jpg" }), e("death", 500, "Died in Westfall", { shot: "/shots/d.jpg" }), e("zone", 100, "First steps in Westfall")]));
  assert.deepEqual(m.slides.map(s => [s.kind, s.title, s.shot, s.bg]), [
    ["zone", "First steps in Westfall", null, "/shots/d.jpg"], ["death", "Died in Westfall", "/shots/d.jpg", "/shots/d.jpg"], ["mount", "Golden Gryphon", "/shots/m.jpg", "/shots/m.jpg"]]);
});
test("nothing saved, no story", () => {
  assert.equal(momentsFor({ journal: [] }), null);
  assert.equal(momentsFor(null), null);
});
