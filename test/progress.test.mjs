// The retail week: from the add-on's SavedVariables (written by addon/tests/run.lua) to the phone's model.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { loadCharacters } from "../lib/load.mjs";
import { buildModel } from "../lib/model.mjs";
import { agentView } from "../lib/agent.mjs";

const read = f => loadCharacters(fs.readFileSync(new URL(f, import.meta.url), "utf8")).characters[0];
const model = buildModel(read("../addon/tests/fixtures/Companion.lua"));

test("vault rows come in the game's order, each slot capped at its threshold", () => {
  assert.deepEqual(model.progress.vault.map(r => r.kind), ["raid", "dungeon"]);
  const [one, two] = model.progress.vault[1].slots;
  assert.deepEqual([one.done, one.have, one.ilvl], [true, 1, 19]);
  assert.deepEqual([two.done, two.have, two.need, two.ilvl], [false, 2, 4, null]);
});
test("keys, renown and lockouts survive the trip", () => {
  const p = model.progress;
  assert.equal(p.mplus.maps[0].level, 9);
  assert.equal(p.mplus.maps[0].timed, false);
  assert.deepEqual(p.renown.map(r => !!r.locked), [false, true]);
  assert.equal(p.lockouts[0].bosses.filter(b => b.dead).length, 1);
});
test("a snapshot from before the week was captured has no progress and still builds", () => {
  const old = read("./fixtures/Companion.lua");
  delete old.snapshot.progress;
  const m = buildModel(old);
  assert.equal(m.progress, null);
  assert.equal(agentView(m, ["progress"]).progress, undefined);
});
test("the AI export says whether the week is over", () => {
  const p = agentView(model, ["progress"]).progress;
  assert.equal(p.thisWeek, false); // the fixture is from 2026-11-01
  assert.equal(p.currencies[0].name, "Crests");
  assert.equal(p.currencies[0].icon, undefined);
});
