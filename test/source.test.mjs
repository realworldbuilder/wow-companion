// Local mode finds the save under any account and prefers the addon's newer name: Altstar.lua, Companion.lua, RPSpec.lua.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

test("local source: newest account wins, the addon's newer name beats its older ones", async () => {
  const wow = fs.mkdtempSync(path.join(os.tmpdir(), "wow-"));
  const sv = a => { const d = path.join(wow, "WTF", "Account", a, "SavedVariables"); fs.mkdirSync(d, { recursive: true }); return d; };
  fs.writeFileSync(path.join(sv("OLD#1"), "Companion.lua"), "CompanionDB = {}");
  fs.writeFileSync(path.join(sv("NEW#1"), "Companion.lua"), "CompanionDB = {}");
  fs.writeFileSync(path.join(sv("NEW#1"), "RPSpec.lua"), "RPSpecDB = {}");
  const past = new Date(Date.now() - 3600e3);
  fs.utimesSync(path.join(wow, "WTF/Account/OLD#1/SavedVariables/Companion.lua"), past, past);
  fs.mkdirSync(path.join(wow, "Screenshots"));
  fs.writeFileSync(path.join(wow, "Screenshots", "WoWScrnShot_120626_211500.jpg"), "x");
  fs.writeFileSync(path.join(wow, "Screenshots", "notes.txt"), "x");
  process.env.COMPANION_WOW = wow;
  delete process.env.COMPANION_MAC;
  const { source } = await import("../lib/source.mjs");
  assert.equal(source.mode, "local");
  const f = await source.find();
  assert.match(f.file, /NEW#1.*Companion\.lua$/);
  fs.writeFileSync(path.join(sv("OLD#1"), "Altstar.lua"), "AltstarDB = {}");
  fs.utimesSync(path.join(wow, "WTF/Account/OLD#1/SavedVariables/Altstar.lua"), past, past);
  assert.match((await source.find()).file, /OLD#1.*Altstar\.lua$/);
  assert.deepEqual(await source.listShots(), ["WoWScrnShot_120626_211500.jpg"]);
});
