// The same hub in Node, for the tests and for trying it here: `node cloud/local.mjs` (PORT, HUB_DATA). This computer only.
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHub } from "./hub.mjs";
const here = path.dirname(fileURLToPath(import.meta.url));
const TYPES = { html: "text/html; charset=utf-8", css: "text/css", js: "text/javascript", json: "application/json", png: "image/png", jpg: "image/jpeg", ttf: "font/ttf", woff2: "font/woff2", webmanifest: "application/manifest+json" };

export function localHub({ dir, publicDir = path.join(here, "public"), now } = {}) {
  fs.mkdirSync(path.join(dir, "files"), { recursive: true });
  const sql = new DatabaseSync(path.join(dir, "hub.db"));
  sql.exec(fs.readFileSync(path.join(here, "schema.sql"), "utf8"));
  const file = k => path.join(dir, "files", k.replace("/", "_"));
  return createHub({
    now,
    db: { run: async (q, ...a) => sql.prepare(q).run(...a), all: async (q, ...a) => sql.prepare(q).all(...a) },
    blobs: { get: async k => fs.existsSync(file(k)) ? fs.readFileSync(file(k)) : null, put: async (k, v) => fs.writeFileSync(file(k), Buffer.from(v)), del: async k => fs.rmSync(file(k), { force: true }) },
    assets: async p => {
      const f = path.normalize(path.join(publicDir, decodeURIComponent(p === "/" ? "/index.html" : p)));
      if (!f.startsWith(publicDir + path.sep) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return new Response("not found", { status: 404 });
      return new Response(fs.readFileSync(f), { headers: { "content-type": f.includes("/demo-data/api/") ? "application/json" : TYPES[path.extname(f).slice(1)] || "application/octet-stream" } });
    },
  });
}
export function serve(hub, port, host = "127.0.0.1") {
  const s = createServer(async (req, res) => {
    const chunks = []; for await (const c of req) chunks.push(c);
    const r = await hub.handle(new Request(`http://${req.headers.host}${req.url}`, { method: req.method, headers: req.headers, body: ["GET", "HEAD"].includes(req.method) ? undefined : Buffer.concat(chunks) }), { ip: req.socket.remoteAddress });
    res.writeHead(r.status, Object.fromEntries(r.headers)).end(Buffer.from(await r.arrayBuffer()));
  });
  return new Promise(ok => s.listen(port, host, () => ok(s)));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 4211);
  await serve(localHub({ dir: process.env.HUB_DATA || path.join(here, ".local") }), port);
  console.log(`hub: http://127.0.0.1:${port}`);
}
