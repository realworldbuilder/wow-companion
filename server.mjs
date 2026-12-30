// altstar: your character on your phone. One Node server (built-ins only) reads the altstar addon's
// SavedVariables (from this computer's WoW folder, or from another Mac over ssh: lib/source.mjs), builds the phone's
// model and serves the app on port 4210 to this computer, your home network and your tailnet. Nothing else can reach it.
import "./lib/env.mjs";
import { createServer } from "node:http";
import fs from "node:fs";
import path from "node:path";
import { networkInterfaces } from "node:os";
import { source } from "./lib/source.mjs";
import { fileURLToPath } from "node:url";
import { byteRange } from "./cloud/range.mjs";
import * as sync from "./lib/sync.mjs";
import { iconRefs } from "./lib/model.mjs";
import { icon, prefetch } from "./lib/icons.mjs";
import { portrait } from "./lib/portrait.mjs";
import { cutout } from "./lib/cutout.mjs";
import { model3d, still, stillId } from "./lib/model3d.mjs";
import { addNote, notesFor, chaptersFor, writeChapter } from "./lib/notes.mjs";
import { writerRequest, writerKey } from "./lib/writer.mjs";
import * as stories from "./lib/stories.mjs";
import { momentsFor } from "./lib/moments.mjs";
import * as changes from "./lib/changes.mjs";
import * as cloud from "./lib/cloud.mjs";
import * as clips from "./lib/clips.mjs";
writerKey();   // made once, copied to the MacBook for Rambleon (contrib/rambleon-claude)
import { DATA as DATA_ROOT } from "./lib/paths.mjs";
// The Path tab and the Forever characters need the Forever Guide project and a Mac running Forever: opt-in.
const FOREVER_ON = process.env.COMPANION_PATH === "1";
const forever = FOREVER_ON ? await import("./lib/forever.mjs") : null;
const foreverChar = FOREVER_ON ? await import("./lib/foreverchar.mjs") : null;

const here = path.dirname(fileURLToPath(import.meta.url));
const VERSION = JSON.parse(fs.readFileSync(path.join(here, "package.json"), "utf8")).version;
const APP = path.join(here, "app");
const DATA = DATA_ROOT;
const PORT = Number(process.env.PORT || 4210);
// the main: opened first on every device. Everyone else is one tap on the name in the header.
const MAIN = process.env.COMPANION_MAIN || "";
// Who may connect: this computer, private home networks and Tailscale. ALTSTAR_HOST=127.0.0.1 keeps it to this computer.
const BIND = process.env.COMPANION_HOST || "0.0.0.0";
const TAILNET = /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./;
const PRIVATE = /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.)/;
const near = a => !!a && (PRIVATE.test(a) || TAILNET.test(a) || a === "::1" || /^f[cd]/i.test(a) || /^fe80:/i.test(a));
const lanAddresses = () => Object.values(networkInterfaces()).flat().filter(i => i && i.family === "IPv4" && !i.internal && near(i.address)).map(i => i.address);
const TYPES = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript",
  ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2", ".ttf": "font/ttf", ".png": "image/png",
  ".jpg": "image/jpeg", ".mp4": "video/mp4", ".jpeg": "image/jpeg", ".svg": "image/svg+xml", ".md": "text/plain; charset=utf-8",
};
const SHOT = /^WoWScrnShot_\d{6}_\d{6}\.(jpe?g|png)$/i;

function json(res, status, body) {
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(body));
}
function file(res, p, type, cache = "no-cache") {
  const st = fs.statSync(p);
  res.writeHead(200, { "content-type": type || TYPES[path.extname(p).toLowerCase()] || "application/octet-stream", "content-length": st.size, "cache-control": cache });
  fs.createReadStream(p).pipe(res);
}
// an iPhone plays a video only from a server that can send part of a file
function ranged(req, res, p) {
  const size = fs.statSync(p).size, r = byteRange(req.headers.range, size);
  if (!r) return file(res, p, null, "public, max-age=86400");
  if (r === "bad") return res.writeHead(416, { "content-range": `bytes */${size}` }).end();
  res.writeHead(206, { "content-type": TYPES[path.extname(p)], "content-length": r.end - r.start + 1, "content-range": `bytes ${r.start}-${r.end}/${size}`, "accept-ranges": "bytes", "cache-control": "public, max-age=86400" });
  fs.createReadStream(p, r).pipe(res);
}
async function body(req) {
  let data = "";
  for await (const chunk of req) { data += chunk; if (data.length > 1e6) throw new Error("too big"); }
  return data ? JSON.parse(data) : {};
}

// The picture behind the character: their newest screenshot, else one the owner put in DATA/backdrops/<retail|forever>.jpg.
function backdrop(c) {
  let best = null;
  for (const day of c.model.journal || []) for (const e of day.entries) if (e.shot && (!best || e.t > best.t)) best = e;
  const own = `${c.game || "retail"}.jpg`;
  return best?.shot || (fs.existsSync(path.join(DATA, "backdrops", own)) ? `/backdrop/${own}` : null);
}

function summary(key, c) {
  const ch = c.model.character;
  return {
    key, name: ch.name, realm: ch.realm, level: ch.level, race: ch.race, class: ch.class, classFile: ch.classFile,
    color: c.model.meta.color, spec: ch.spec, role: ch.role, ilvl: ch.ilvl, takenAt: c.model.meta.takenAt, hero: c.hero,
    portrait: c.portrait, cutout: c.portrait ? c.portrait.replace("/portrait/", "/cutout/") : null, backdrop: backdrop(c), line: ch.line, game: c.game || "retail", main: ch.name === MAIN,
  };
}

async function handle(req, res) {
  const url = new URL(req.url, "http://x");
  const p = decodeURIComponent(url.pathname);
  const host = (req.headers.host || "").replace(/:\d+$/, "").replace(/^\[|\]$/g, "");
  const peer = (req.socket.remoteAddress || "").replace(/^::ffff:/, "");
  // only nearby machines, and only by address or a local name (no DNS rebinding from a web page)
  if (!near(peer)) return res.writeHead(403).end("not on your network");
  if (!(host === "localhost" || near(host) || /\.(local|ts\.net)$/.test(host) || /^[a-z0-9-]+$/i.test(host))) return res.writeHead(421).end("wrong host");

  if (p === "/config.js") {
    res.writeHead(200, { "content-type": "text/javascript", "cache-control": "no-cache" });
    return res.end(`window.COMPANION=${JSON.stringify({ path: FOREVER_ON, changes: changes.on })};`);
  }

  if (p === "/api/characters") {
    const list = [...sync.characters].map(([key, c]) => ({ ...summary(key, c), moments: momentsFor(c.model, stories.storiesFor(key)) })).sort((a, b) => (b.takenAt || 0) - (a.takenAt || 0));
    return json(res, 200, { sync: sync.syncInfo(), characters: list });
  }
  let m;
  if ((m = /^\/api\/character\/(.+)$/.exec(p))) {
    const c = sync.characters.get(m[1]);
    if (!c) return json(res, 404, { error: "no such character" });
    return json(res, 200, {
      sync: c.game === "forever" && foreverChar ? foreverChar.syncInfo() : sync.syncInfo(), ...summary(m[1], c), model: c.model, loadouts: c.model.talents?.loadouts || [],
      notes: notesFor(m[1]), chapters: chaptersFor(m[1]), stories: stories.storiesFor(m[1]),
    });
  }
  if (p === "/api/notes" && req.method === "POST") {
    const { key, text } = await body(req);
    if (!sync.characters.has(key)) return json(res, 404, { error: "no such character" });
    const note = addNote(key, text);
    if (!note) return json(res, 400, { error: "write something" });
    if (sync.characters.get(key).game === "forever" && foreverChar) foreverChar.rebuildNow(); else sync.rebuild();
    return json(res, 200, { ok: true, note });
  }
  if (p === "/api/write" && req.method === "POST") {   // Rambleon's chapter writer on the MacBook (lib/writer.mjs)
    const out = await writerRequest(peer, req.headers, await body(req));
    return json(res, out.status, out.body);
  }
  if (p === "/api/chapter" && req.method === "POST") {
    const { key, force } = await body(req);
    const c = sync.characters.get(key);
    if (!c) return json(res, 404, { error: "no such character" });
    const out = await writeChapter(key, c.model, { force: !!force });
    return json(res, out.error ? 503 : 200, out);
  }
  // the Forever character's next session (the Path tab)
  if (/^\/api\/forever/.test(p) && !forever) return json(res, 404, { error: "the Path tab is off (ALTSTAR_PATH=1)" });
  if (p === "/api/forever") return json(res, 200, forever.payload());
  if (p === "/api/forever/sync" && req.method === "POST") { await forever.tick(); return json(res, 200, forever.payload()); }
  if (p === "/api/forever/plan" && req.method === "POST") {
    const { key } = await body(req);
    const out = forever.startPlan(key);
    return json(res, out.error ? 409 : 200, { ...out, ...forever.payload() });
  }
  // What changed: the newest Forever builds and hotfixes, sorted for this character (lib/changes.mjs)
  if ((m = /^\/api\/changes\/(.+)$/.exec(p))) {
    if (!changes.on) return json(res, 404, { error: "What changed is off (ALTSTAR_PATCHES)" });
    const c = sync.characters.get(m[1]);
    if (!c) return json(res, 404, { error: "no such character" });
    if (c.game !== "forever") return json(res, 200, { on: true, forever: false, entries: [] });
    return json(res, 200, { forever: true, ...changes.forCharacter(c.model) });
  }
  if (p === "/api/sync" && req.method === "POST") { await sync.tick(); return json(res, 200, sync.syncInfo()); }

  if ((m = /^\/shots\/([^/]+)$/.exec(p))) {
    const f = path.join(DATA, "shots", m[1]);
    if (!SHOT.test(m[1]) || !fs.existsSync(f)) return res.writeHead(404).end();
    return file(res, f, null, "public, max-age=86400");
  }
  if ((m = /^\/clips\/([^/]+)$/.exec(p))) {
    const f = clips.clipFile(m[1]);
    if (!f) return res.writeHead(404, { "cache-control": "no-store" }).end();
    return ranged(req, res, f);
  }
  if ((m = /^\/backdrop\/(retail|forever)\.jpg$/.exec(p))) {
    const f = path.join(DATA, "backdrops", `${m[1]}.jpg`);
    if (!fs.existsSync(f)) return res.writeHead(404).end();
    return file(res, f, "image/jpeg", "public, max-age=86400");
  }
  if ((m = /^\/icon\/(spell|item|file)\/(\d+)\.png$/.exec(p))) {
    let fileId;
    for (const c of sync.characters.values()) fileId ||= c.fileIcons[`${m[1]}:${m[2]}`];
    const got = await icon(m[1], m[2], fileId);
    if (!got) return res.writeHead(404, { "cache-control": "public, max-age=3600" }).end();
    return file(res, got.file, got.type, "public, max-age=604800");
  }
  if ((m = /^\/model\/(.+)\.glb$/.exec(p))) {
    const got = await model3d(m[1], sync.characters.get(m[1]));
    if (!got) return res.writeHead(404, { "cache-control": "no-store" }).end();
    return file(res, got.file, "model/gltf-binary", "public, max-age=3600");
  }
  if ((m = /^\/cutout\/(.+)\.png$/.exec(p))) {
    const c = sync.characters.get(m[1]);
    const src = c?.portraitFile || (c?.entry.mog?.code ? (await portrait(m[1], c.entry.mog.code))?.file : (await still(m[1], c))?.file);
    const got = src ? await cutout(src) : null;
    if (!got) return res.writeHead(404, { "cache-control": "no-store" }).end();
    return file(res, got.file, "image/png", "public, max-age=3600");
  }
  if ((m = /^\/portrait\/(.+)\.png$/.exec(p))) {
    const c = sync.characters.get(m[1]);
    if (c?.portraitFile) return file(res, c.portraitFile, "image/png", "public, max-age=3600");
    const got = c?.entry.mog?.code ? await portrait(m[1], c.entry.mog.code) : await still(m[1], c);
    if (!got) return res.writeHead(404, { "cache-control": "no-store" }).end();
    return file(res, got.file, "image/png", "public, max-age=3600");
  }

  // the app
  let rel = p === "/" ? "/index.html" : p;
  const target = path.normalize(path.join(APP, rel));
  if (!target.startsWith(APP + path.sep) || !fs.existsSync(target) || fs.statSync(target).isDirectory()) return res.writeHead(404).end("not found");
  return file(res, target, null, rel === "/index.html" ? "no-cache" : "public, max-age=300");
}

const server = (hostLabel) => createServer((req, res) => {
  handle(req, res).catch(e => { console.error(req.url, e.message); if (!res.headersSent) res.writeHead(500).end(String(e.message)); });
});

sync.onChange(() => {
  for (const c of sync.characters.values()) prefetch(iconRefs(c.model), c.fileIcons).catch(() => {});
  for (const [key, c] of sync.characters) if (c.entry.mog?.code) portrait(key, c.entry.mog.code).catch(() => {});
});
sync.start();
stories.start();
clips.start(() => [...sync.characters.values()].map(c => c.model), () => { sync.rebuild(); foreverChar?.rebuildNow(); });
if (FOREVER_ON) {
  forever.start();
  // the Forever characters join the same list, keyed like the Path tab's ("91-Rambleon-Birdsong")
  foreverChar.onChange(list => {
    for (const [key, c] of sync.characters) if (c.game === "forever" && !list.find(x => x.key === key)) sync.characters.delete(key);
    for (const c of list) {
      // no still of them on disk, but a look we know: draw them in today's gear (?v= changes when the gear does)
      const id = c.portrait ? null : stillId(c.key, c);
      if (id) { c.portrait = `/portrait/${encodeURIComponent(c.key)}.png?v=${id}`; still(c.key, c).catch(() => {}); }
      sync.characters.set(c.key, c);
    }
    foreverChar.prefetchIcons(list);
  });
  foreverChar.start();
}

server().listen(PORT, BIND, () => {
  cloud.start(`http://127.0.0.1:${PORT}`);
  console.log(`altstar ${VERSION}: reading ${source.where}`);
  console.log(`  this computer: http://localhost:${PORT}`);
  if (BIND !== "127.0.0.1") for (const a of lanAddresses()) console.log(`  your phone:    http://${a}:${PORT}   (same Wi-Fi${TAILNET.test(a) ? " or Tailscale" : ""}; Share → Add to Home Screen)`);
});
