// The app's own pages over made-up data, for the simulator run (ios/screens.sh): the demo character, plus one on WoW Forever
// with a path. node serve.mjs [repo root] [port]
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
const root = path.resolve(process.argv[2] || path.join(import.meta.dirname, "../..")), port = +process.argv[3] || 4557;
const demo = path.join(root, "site/demo"), read = p => JSON.parse(fs.readFileSync(path.join(demo, p), "utf8"));
const list = read("api/characters"), hunter = list.characters[0], now = Date.now() / 1000 - 7200;
const KEY = "Wayfarer-Forever", who = { key: KEY, name: "Wayfarer", realm: "Forever", level: 46, game: "forever", main: true, takenAt: now, line: "Level 46 Night Elf Hunter" };
const step = (n, zone) => ({ title: zone, zone, levels: "44-46", done: 1, total: 4, note: "All of these share the coast.", tasks: [
  { do: "accept", text: `Pick up the harbour errands ${n}`, done: true },
  { do: "complete", text: "Clear the beach", quest: { inLog: true, xp: 5000 }, objectives: [{ text: "Raiders 4/10" }, { text: "Crates 10/10", done: true }], x: 73, y: 47 },
  { do: "go", text: "Follow the road south to the hills", x: 40, y: 52 },
  { do: "turnin", text: "Hand in at the port", ready: true, quest: { inLog: true, xp: 5400 }, at: "Port" }] });
const plan = { title: "Sand and salt", summary: "Finish the coast, then the hills to the south.", done: 3, total: 12, pays: 18000, made: new Date().toISOString(), which: "active", by: "claude",
  tips: ["Keep water on your bars."], steps: [step(1, "The port"), step(2, "The hills"), step(3, "The crater")], professions: [] };
const forever = { ...who, classFile: "HUNTER", class: "Hunter", savedAt: now, xp: 92873, xpMax: 123200, rested: 4000, money: 104850, hearth: "The port", zone: "The coast", logCount: 14, professions: [], otherQuests: [], zones: [], dungeons: [],
  day: { day: "2026-12-29", seconds: 9000, xp: 51000, turnedIn: 12, kills: 140 }, plan };
function detail() {
  const d = structuredClone(read(`api/character/${hunter.key}`));
  Object.assign(d, who); Object.assign(d.model.character, { name: who.name, level: 46 });
  d.model.progress = null; d.model.guide = null;
  d.model.forever = { xp: forever.xp, xpMax: forever.xpMax, money: forever.money, zone: forever.zone, hearth: forever.hearth, plan: { title: plan.title }, day: forever.day, professions: [] };
  return d;
}
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".ttf": "font/ttf", ".webmanifest": "application/json" };
http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  const json = o => { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(o)); };
  if (p === "/config.js") { res.writeHead(200, { "content-type": "text/javascript" }); return res.end("window.COMPANION={path:true};"); }
  if (p === "/api/characters") return json({ ...list, sync: { ...list.sync, macReachable: true }, characters: [{ ...hunter, ...who }, { ...hunter, main: false }] });
  if (p === "/api/forever") return json({ characters: [forever], sync: { macReachable: true }, auto: { on: true } });
  if (p === `/api/character/${KEY}`) return json(detail());
  for (const dir of [path.join(root, "app"), demo]) {
    const f = path.join(dir, p === "/" ? "index.html" : p);
    if (f.startsWith(dir) && fs.existsSync(f) && fs.statSync(f).isFile()) {
      res.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/json", "cache-control": "no-store" });
      // small text in the note field, as pages already online have it: the app itself must keep iOS from zooming in
      if (p === "/app.css") return res.end(fs.readFileSync(f, "utf8").replace(/(\.compose textarea \{[^}]*font: )16px/, (_, a) => a + "15px"));
      return fs.createReadStream(f).pipe(res);
    }
  }
  res.writeHead(404); res.end();
}).listen(port, "127.0.0.1");
