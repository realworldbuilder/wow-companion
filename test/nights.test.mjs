// The nights of a Forever character: in ForeverGuide.lua, in the Rambleon.lua of before, or in both.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "altstar-nights-"));
process.env.COMPANION_DATA = root;
const { mergeNights, journalFrom } = await import("../lib/foreverchar.mjs");

const night = (id, startedAt, n) => ({ id, startedAt, events: Array.from({ length: n }, (_, i) => ({ type: "LEVEL_UP", t: startedAt + i, level: i })) });

test("every night once, oldest first, the longer copy of one in both", () => {
  const before = { sessions: [night("a", 1, 2), night("b", 5, 4)] };
  const now = { sessions: [night("c", 9, 1), night("b", 5, 6)] };
  const both = mergeNights(before, now);
  assert.deepEqual(both.sessions.map(s => [s.id, s.events.length]), [["a", 2], ["b", 6], ["c", 1]]);
  assert.equal(journalFrom(both).length, 9);
});

test("one place or none", () => {
  assert.equal(mergeNights(undefined, { sessions: [night("a", 1, 2)] }).sessions.length, 1);
  assert.equal(mergeNights({ sessions: [night("a", 1, 2)] }, undefined).sessions.length, 1);
  assert.deepEqual(mergeNights(undefined, null).sessions, []);
  assert.equal(mergeNights({ sessions: { 1: night("a", 1, 2) } }).sessions.length, 1);      // a sparse Lua list
});
