// The Forever talent code, from the add-on's save (ForeverGuideDB.kit.talents.importString) to GET /api/character/<key>.
// The real server on a spare port over a temporary data folder, with no Mac and no Python to reach.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import { createServer } from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "companion-code-"));
const CODE = "CwPAAAAAAAAAAAAAAAAAAAAAAYMbzMzMzYmZGzMDAAAAAAA+/test==";
const talents = code => `["talents"] = { ["nodes"] = { { ["name"] = "Aimed Shot", ["rank"] = 1, ["maxRank"] = 1 } }, ${code ? `["importString"] = "${code}",` : ""} },`;
const kits = { "1-Withcode-Test": talents(CODE), "1-Nocode-Test": talents(null), "1-Notalents-Test": "" };

const saved = path.join(tmp, "data", "forever", "saved");
fs.mkdirSync(saved, { recursive: true });
for (const [key, body] of Object.entries(kits)) fs.writeFileSync(path.join(saved, `${key}.lua`), `ForeverGuideDB = { ["kit"] = { ["takenAt"] = 1796617023, ["level"] = 50, ${body} }, }\n`);
fs.writeFileSync(path.join(tmp, "data", "forever", "model.json"), JSON.stringify({
  model: { builtAt: 1, problems: [], characters: Object.keys(kits).map(key => ({ key, name: key.split("-")[1], level: 50, class: "Hunter", classFile: "HUNTER", race: "Night Elf", savedAt: 1796617023 })) },
}));

const port = await new Promise(resolve => { const s = createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const base = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, [path.join(root, "server.mjs")], {
  env: {
    ...process.env, PORT: String(port), COMPANION_HOST: "127.0.0.1", COMPANION_DATA: path.join(tmp, "data"), COMPANION_WOW: path.join(tmp, "wow"),
    COMPANION_MAC: "", COMPANION_PATH: "1", COMPANION_PYTHON: path.join(tmp, "no-python"), COMPANION_AUTOPLAN: "0", COMPANION_FOREVER_PORTRAITS: tmp,
  },
  stdio: "ignore",
});
after(async () => {
  if (server.exitCode === null) await new Promise(resolve => { server.on("exit", resolve); server.kill(); });
  fs.rmSync(tmp, { recursive: true, force: true });
});

async function talentsOf(key) {
  for (let i = 0; i < 100; i++) {
    try { const res = await fetch(`${base}/api/character/${key}`); if (res.ok) return (await res.json()).model.talents; } catch { /* starting */ }
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error(`${key} never reached the API`);
}

test("the Forever talent code reaches the API exactly as the add-on saved it", async () => {
  const t = await talentsOf("1-Withcode-Test");
  assert.equal(t.importString, CODE);
  assert.equal(t.calcUrl, null, "Wowhead's calculator would draw the retail tree");
});

test("a character with talents but no saved code gets null, and one with no talents gets none", async () => {
  const t = await talentsOf("1-Nocode-Test");
  assert.equal(t.importString, null);
  assert.equal(t.nodes.length, 1);
  assert.equal(await talentsOf("1-Notalents-Test"), null);
});
