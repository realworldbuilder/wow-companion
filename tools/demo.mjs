#!/usr/bin/env node
// The site's live demo: the real app over a real snapshot (test/fixtures/Companion.lua), frozen into static files.
// Starts the server on a spare port in local mode, saves every page, API answer, icon and portrait the app asks for,
// and rewrites absolute paths to relative so it works under realworldbuilder.github.io/wow-companion/demo/.
//   node tools/demo.mjs [out=site/demo]
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const OUT = path.resolve(process.argv[2] || path.join(root, "site", "demo"));
const PORT = 4290 + Math.floor(Math.random() * 9);
const BASE = `http://127.0.0.1:${PORT}`;

// a fake game folder holding the fixture, a data dir that reuses the real icon cache when there is one
const wow = fs.mkdtempSync(path.join(os.tmpdir(), "companion-demo-wow-"));
const sv = path.join(wow, "WTF", "Account", "DEMO", "SavedVariables");
fs.mkdirSync(sv, { recursive: true });
fs.copyFileSync(path.join(root, "test", "fixtures", "Companion.lua"), path.join(sv, "Companion.lua"));
const data = fs.mkdtempSync(path.join(os.tmpdir(), "companion-demo-data-"));
const cache = process.env.COMPANION_ICON_CACHE || path.join(root, "data");
for (const f of ["icons", "icon-names.json", "portraits"]) {
  if (fs.existsSync(path.join(cache, f))) fs.cpSync(path.join(cache, f), path.join(data, f), { recursive: true });
}

const server = spawn(process.execPath, [path.join(root, "companion.mjs")], {
  env: { ...process.env, PORT: String(PORT), COMPANION_WOW: wow, COMPANION_DATA: data, COMPANION_HOST: "127.0.0.1", COMPANION_MAC: "", COMPANION_PATH: "0" },
  stdio: "inherit",
});
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rel = s => s
  .replace(/(["'`(])\/(api|icon|portrait|cutout|shots|clips|fonts|config\.js|path\.js|week\.js|share\.js|stories\.js|pair\.js|app\.js|app\.css|manifest\.webmanifest|apple-touch-icon\.png)/g, "$1$2");

async function save(urlPath, file, transform) {
  const res = await fetch(BASE + urlPath);
  if (!res.ok) return false;
  const dest = path.join(OUT, file || urlPath.replace(/^\//, "") || "index.html");
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  if (transform) fs.writeFileSync(dest, transform(await res.text()));
  else fs.writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
  return true;
}

try {
  for (let i = 0; i < 50; i++) { try { if ((await fetch(BASE + "/api/characters")).ok) break; } catch {} await sleep(200); }
  await sleep(1500); // the first sync
  fs.rmSync(OUT, { recursive: true, force: true });
  const demoNote = s => s.replace("<body>", `<body class="demo">`);
  await save("/", "index.html", s => demoNote(rel(s)));
  for (const f of ["app.css", "app.js", "path.js", "week.js", "scenes.js", "share.js", "stories.js", "pair.js", "manifest.webmanifest", "apple-touch-icon.png", "fonts/Cinzel.ttf"]) {
    await save("/" + f, f, /\.(css|js|webmanifest)$/.test(f) ? rel : null);
  }
  // static hosting cannot take notes or write chapters: say so instead of failing quietly
  const js = path.join(OUT, "app.js");
  fs.writeFileSync(js, `window.COMPANION_DEMO = true;\n` + fs.readFileSync(js, "utf8"));
  fs.writeFileSync(path.join(OUT, "config.js"), `window.COMPANION={"path":false};`);
  const list = await (await fetch(BASE + "/api/characters")).json();
  list.sync = { ...list.sync, syncedAt: Date.now(), where: "demo", lastError: null, macReachable: true };
  fs.mkdirSync(path.join(OUT, "api", "character"), { recursive: true });
  fs.writeFileSync(path.join(OUT, "api", "characters"), rel(JSON.stringify(list)));
  let icons = 0;
  for (const c of list.characters) {
    const d = await (await fetch(BASE + `/api/character/${encodeURIComponent(c.key)}`)).json();
    d.sync = list.sync;
    const text = rel(JSON.stringify(d));
    fs.writeFileSync(path.join(OUT, "api", "character", c.key), text);
    const want = new Set([...text.matchAll(/spell:(\d+)/g)].map(m => `spell/${m[1]}`));
    for (const g of d.model.gear || []) if (g.itemId) want.add(`item/${g.itemId}`);
    for (const m of text.matchAll(/"spellId":(\d+)/g)) want.add(`spell/${m[1]}`);
    for (const w of want) if (await save(`/icon/${w}.png`)) icons++;
    if (c.portrait) await save(`/portrait/${encodeURIComponent(c.key)}.png`, `portrait/${c.key}.png`);
    if (c.cutout) for (let i = 0; i < 40 && !(await save(`/cutout/${encodeURIComponent(c.key)}.png`, `cutout/${c.key}.png`)); i++) await sleep(500); // drawn on first ask
  }
  console.log(`demo: ${OUT} (${list.characters.length} character(s), ${icons} icons)`);
} finally {
  server.kill();
  fs.rmSync(wow, { recursive: true, force: true });
  fs.rmSync(data, { recursive: true, force: true });
}
