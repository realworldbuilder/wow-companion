#!/usr/bin/env node
// Fills cloud/public: the app, and the demo character everyone sees before pairing (the test fixture, scrubbed like any other).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { pages, pictures, fetchPicture } from "../lib/cloud.mjs";
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, ".."), out = path.join(here, "public");
fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(path.join(root, "app"), out, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "companion-hub-")), sv = path.join(tmp, "wow/WTF/Account/DEMO/SavedVariables");
fs.mkdirSync(sv, { recursive: true }); fs.copyFileSync(path.join(root, "test/fixtures/Companion.lua"), path.join(sv, "Companion.lua"));
const env = { PATH: process.env.PATH, HOME: process.env.HOME, PORT: "4298", COMPANION_HOST: "127.0.0.1", COMPANION_WOW: path.join(tmp, "wow"), COMPANION_DATA: path.join(tmp, "data") };
const child = spawn(process.execPath, [path.join(root, "server.mjs")], { env, stdio: "ignore" }), base = "http://127.0.0.1:4298";
try {
  let map = new Map();
  for (let i = 0; i < 120 && !map.has("api/characters"); i++) { await new Promise(r => setTimeout(r, 500)); map = await pages(base).catch(() => new Map()); }
  if (!map.has("api/characters")) throw new Error("the demo character did not load");
  const write = (p, b) => { const f = path.join(out, "demo-data", p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, b); };
  for (const [p, t] of map) write(p, t);
  let n = 0; for (const [p, u] of pictures(map)) { const b = await fetchPicture(base, u); if (b) { write(p, b); n++; } }
  console.log(`cloud/public: app and demo (${map.size} pages, ${n} pictures)`);
} finally { child.kill(); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
