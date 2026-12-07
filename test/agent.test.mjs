// The AI view and the MCP server, against a real snapshot (Companion 0.1.0, 26 Nov 2026, other players' chat removed).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readCharacters, agentView, pick, listing, SECTIONS } from "../lib/agent.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(here, "fixtures", "Companion.lua");

test("reads the fixture and lists the character", async () => {
  const { characters } = await readCharacters({ file: FIXTURE });
  const [c] = listing(characters);
  assert.equal(c.name, "Alaranarises");
  assert.match(c.line, /Marksmanship Hunter/);
});

test("every section comes back, and only what was asked", async () => {
  const { characters } = await readCharacters({ file: FIXTURE });
  const m = pick(characters, "alaranarises").model;
  const all = agentView(m);
  for (const s of ["character", "stats", "gear", "talents", "keybinds", "guide", "journal"]) assert.ok(all[s], s);
  assert.equal(all.keybinds["Main bar"]["1"], "Aimed Shot");
  assert.ok(all.talents.importString.length > 20);
  assert.ok(all.gear.every(g => g.slot && g.name));
  const some = agentView(m, ["gear"]);
  assert.deepEqual(Object.keys(some), ["gear"]);
  assert.ok(SECTIONS.includes("journal"));
});

test("MCP: initialize, list tools, call get_character", async () => {
  const p = spawn(process.execPath, [path.join(here, "..", "companion.mjs"), "mcp"], { env: { ...process.env, COMPANION_FILE: FIXTURE } });
  const lines = [];
  let buf = "";
  p.stdout.on("data", d => { buf += d; let i; while ((i = buf.indexOf("\n")) >= 0) { lines.push(JSON.parse(buf.slice(0, i))); buf = buf.slice(i + 1); } });
  const send = m => p.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...m }) + "\n");
  send({ id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } });
  send({ method: "notifications/initialized" });
  send({ id: 2, method: "tools/list" });
  send({ id: 3, method: "tools/call", params: { name: "get_character", arguments: { sections: ["talents"] } } });
  send({ id: 4, method: "tools/call", params: { name: "get_character", arguments: { character: "Nobody" } } });
  const deadline = Date.now() + 5000;
  while (lines.length < 4 && Date.now() < deadline) await new Promise(r => setTimeout(r, 50));
  p.kill();
  const by = Object.fromEntries(lines.map(l => [l.id, l]));
  assert.equal(by[1].result.serverInfo.name, "wow-companion");
  assert.deepEqual(by[2].result.tools.map(t => t.name), ["list_characters", "get_character"]);
  const got = JSON.parse(by[3].result.content[0].text);
  assert.equal(got.talents.heroTree, "Dark Ranger");
  assert.equal(by[4].result.isError, true);
});
