// The hub: what a player's computer publishes, so their phone can read it from anywhere. It is a locker, not a second
// server: the computer builds every page (lib/cloud.mjs strips other players first) and the hub only keeps the
// finished files, hands out pairing codes and deletes on request. No names, emails or passwords: an account is a random id.
// Web-standard Request/Response, so the same code runs on Cloudflare (worker.mjs) and in Node (local.mjs, the tests).
//   db: { run(sql, ...args), all(sql, ...args) }   blobs: { get(key), put(key, bytes), del(key) }   assets(path) → Response
const DAY = 86400e3;
import { byteRange } from "./range.mjs";
export const LIMITS = { object: 6e6, account: 80e6, objects: 1500, codeMs: 10 * 60e3, idleMs: 180 * DAY };
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";                        // no 0/O, 1/I/L
const COOKIE = "companion";
const PATHS = [
  [/^api\/(characters|forever)$/, "application/json"],
  [/^api\/(character|changes)\/[^/]{1,120}$/, "application/json"],
  [/^(portrait|cutout)\/[^/]{1,120}\.png$/, "image/png"],
  [/^shots\/WoWScrnShot_\d{6}_\d{6}\.(jpe?g|png)$/i, "image"],
  [/^clips\/\d{9,11}-[a-z]+\.mp4$/, "video/mp4"],
  [/^clips\/\d{9,11}-[a-z]+\.jpg$/, "image/jpeg"],
  [/^backdrop\/(retail|forever)\.jpg$/, "image/jpeg"],
  [/^icon\/(spell|item|file)\/\d{1,10}\.png$/, "image"],
];

const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
const sha = async x => hex(await crypto.subtle.digest("SHA-256", typeof x === "string" ? new TextEncoder().encode(x) : x));
const random = n => hex(crypto.getRandomValues(new Uint8Array(n)));
function newCode() {
  let out = "";
  while (out.length < 8) { const b = crypto.getRandomValues(new Uint8Array(1))[0]; if (b < 248) out += ALPHABET[b % 31]; }   // 248 = 8 × 31, no bias
  return out;
}
const cleanCode = s => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const json = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store", "x-content-type-options": "nosniff", ...headers } });
class Refuse extends Error { constructor(status, message) { super(message); this.status = status; } }

// what the bytes are, not what the sender says they are
function typeOf(path, bytes) {
  const want = PATHS.find(([re]) => re.test(path))?.[1];
  if (!want) return null;
  if (want === "application/json") { try { JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); return want; } catch { return null; } }
  const b = new Uint8Array(bytes.slice ? bytes.slice(0, 8) : bytes);
  if (want === "video/mp4") return String.fromCharCode(...b.slice(4, 8)) === "ftyp" ? want : null;
  const is = b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 ? "image/png" : b[0] === 0xff && b[1] === 0xd8 ? "image/jpeg" : null;
  return is && (want === "image" || want === is) ? is : null;
}

export function createHub({ db, blobs, assets, now = () => Date.now() }) {
  async function limit(k, max, ms) {
    const t = now();
    const [row] = await db.all("INSERT INTO limits (k, n, until) VALUES (?, 1, ?) ON CONFLICT (k) DO UPDATE SET n = CASE WHEN until < ? THEN 1 ELSE n + 1 END, until = CASE WHEN until < ? THEN excluded.until ELSE until END RETURNING n", k, t + ms, t, t);
    if (row.n > max) throw new Refuse(429, "Too many tries. Wait a few minutes.");
  }
  async function addToken(account, role) {
    const token = `${role[0]}_${random(32)}`;
    await db.run("INSERT INTO tokens (hash, account, role, created) VALUES (?, ?, ?, ?)", await sha(token), account, role, now());
    return token;
  }
  async function who(req) {
    const bearer = /^Bearer (.+)$/.exec(req.headers.get("authorization") || "")?.[1];
    const cookie = new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w]+)`).exec(req.headers.get("cookie") || "")?.[1];
    const token = bearer || cookie;
    if (!token) return null;
    if (token === "demo") return { account: "demo", role: "phone" };
    const [row] = await db.all("SELECT account, role FROM tokens WHERE hash = ?", await sha(token));
    return row ? { ...row, token } : null;
  }
  async function need(req, role) {
    const me = await who(req);
    if (!me) throw new Refuse(401, "Not connected. Enter a code from your computer.");
    if (role && me.role !== role) throw new Refuse(403, "Only the computer can do that.");
    return me;
  }
  async function erase(account) {
    // the tokens first: whatever happens after this, nobody can read it
    await db.run("DELETE FROM tokens WHERE account = ?", account);
    await db.run("DELETE FROM codes WHERE account = ?", account);
    for (const o of await db.all("SELECT DISTINCT hash FROM objects WHERE account = ?", account)) await blobs.del(`${account}/${o.hash}`);
    await db.run("DELETE FROM objects WHERE account = ?", account);
    await db.run("DELETE FROM accounts WHERE id = ?", account);
  }
  async function dropBlob(account, hash) {
    if (!(await db.all("SELECT 1 FROM objects WHERE account = ? AND hash = ? LIMIT 1", account, hash)).length) await blobs.del(`${account}/${hash}`);
  }
  const body = async req => { const t = await req.text(); if (t.length > 1e6) throw new Refuse(413, "Too big."); try { return JSON.parse(t || "{}"); } catch { throw new Refuse(400, "Not JSON."); } };
  const cookieFor = (req, token, age) => `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${new URL(req.url).protocol === "https:" ? "; Secure" : ""}`;

  async function api(req, path, ip) {
    // A cookie alone never changes anything: another website cannot add this header without permission we do not give.
    if (!req.headers.get("x-companion")) throw new Refuse(400, "Missing x-companion header.");
    const at = `${req.method} ${path}`;
    if (at === "POST hub/new") {
      await limit(`new:${await sha(ip)}`, 5, 3600e3);
      const id = random(12), t = now();
      await db.run("INSERT INTO accounts (id, created, seen) VALUES (?, ?, ?)", id, t, t);
      return json(200, { token: await addToken(id, "computer") });
    }
    if (at === "POST hub/claim") {
      const code = cleanCode((await body(req)).code);
      if (code === "DEMO") return json(200, { token: "demo", demo: true }, { "set-cookie": cookieFor(req, "demo", 86400) });
      await limit(`claim:${await sha(ip)}`, 10, 600e3);
      const [row] = await db.all("DELETE FROM codes WHERE hash = ? RETURNING account, expires", await sha(code));   // one use, even if two phones race
      if (!row || row.expires < now()) throw new Refuse(404, "That code is not right, or it has run out. Get a new one on your computer.");
      const token = await addToken(row.account, "phone");
      return json(200, { token }, { "set-cookie": cookieFor(req, token, 365 * 86400) });
    }
    if (at === "POST hub/leave") {                                           // this phone only
      const me = await need(req);
      if (me.token) await db.run("DELETE FROM tokens WHERE hash = ? AND role = 'phone'", await sha(me.token));
      return json(200, { ok: true }, { "set-cookie": cookieFor(req, "", 0) });
    }
    if (at === "DELETE hub/account") {
      const me = await need(req);
      if (me.account !== "demo") await erase(me.account);
      return json(200, { ok: true }, { "set-cookie": cookieFor(req, "", 0) });
    }
    const me = await need(req, "computer");
    if (at === "POST hub/pair") {
      await db.run("DELETE FROM codes WHERE account = ? OR expires < ?", me.account, now());
      const code = newCode();
      await db.run("INSERT INTO codes (hash, account, expires) VALUES (?, ?, ?)", await sha(code), me.account, now() + LIMITS.codeMs);
      return json(200, { code: `${code.slice(0, 4)}-${code.slice(4)}`, minutes: LIMITS.codeMs / 60e3 });
    }
    if (at === "POST hub/plan") {                                            // { path: hash } → what is missing or different
      const { files } = await body(req);
      const have = new Map((await db.all("SELECT path, hash FROM objects WHERE account = ?", me.account)).map(o => [o.path, o.hash]));
      await db.run("UPDATE accounts SET seen = ? WHERE id = ?", now(), me.account);
      return json(200, { need: Object.keys(files || {}).filter(p => have.get(p) !== files[p]) });
    }
    if (at === "POST hub/commit") {                                          // everything not named is gone
      const { paths } = await body(req);
      if (!Array.isArray(paths) || !paths.includes("api/characters")) throw new Refuse(400, "Nothing to keep.");
      // two queries however many files go: the free plan allows 50 a request
      const gone = await db.all("DELETE FROM objects WHERE account = ? AND path NOT IN (SELECT value FROM json_each(?)) RETURNING hash", me.account, JSON.stringify(paths));
      const left = new Set(gone.length ? (await db.all("SELECT DISTINCT hash FROM objects WHERE account = ?", me.account)).map(o => o.hash) : []);
      for (const h of new Set(gone.map(o => o.hash))) if (!left.has(h)) await blobs.del(`${me.account}/${h}`);
      return json(200, { ok: true });
    }
    if (req.method === "PUT" && path.startsWith("hub/o/")) {
      const to = path.slice(6);
      if (Number(req.headers.get("content-length") || 0) > LIMITS.object) throw new Refuse(413, "That file is too big.");
      const bytes = await req.arrayBuffer();
      if (bytes.byteLength > LIMITS.object) throw new Refuse(413, "That file is too big.");
      const type = typeOf(to, bytes);
      if (!type) throw new Refuse(415, "Not a file the app uses.");
      const [sum] = await db.all("SELECT COUNT(*) AS n, COALESCE(SUM(size), 0) AS size FROM objects WHERE account = ? AND path <> ?", me.account, to);
      if (sum.n >= LIMITS.objects || sum.size + bytes.byteLength > LIMITS.account) throw new Refuse(413, "Your space is full.");
      const hash = await sha(bytes);
      const [old] = await db.all("SELECT hash FROM objects WHERE account = ? AND path = ?", me.account, to);
      await blobs.put(`${me.account}/${hash}`, bytes);
      await db.run("INSERT INTO objects (account, path, hash, size, type) VALUES (?, ?, ?, ?, ?) ON CONFLICT (account, path) DO UPDATE SET hash = excluded.hash, size = excluded.size, type = excluded.type", me.account, to, hash, bytes.byteLength, type);
      if (old && old.hash !== hash) await dropBlob(me.account, old.hash);
      return json(200, { ok: true });
    }
    throw new Refuse(404, "No such thing.");
  }

  async function read(req, path) {
    const me = await need(req);
    if (me.account === "demo") return assets(`/demo-data/${path.split("/").map(encodeURIComponent).join("/")}`);
    const [o] = await db.all("SELECT hash, type, size FROM objects WHERE account = ? AND path = ?", me.account, path);
    if (!o) return json(404, { error: "not here" });
    const tag = `"${o.hash}"`, headers = { "content-type": o.type, etag: tag, "x-content-type-options": "nosniff", vary: "cookie, authorization",
      "cache-control": o.type === "application/json" ? "private, no-cache" : "private, max-age=3600" };
    if (req.headers.get("if-none-match") === tag) return new Response(null, { status: 304, headers });
    const data = await blobs.get(`${me.account}/${o.hash}`);
    if (!data) return json(404, { error: "not here" });
    if (o.type !== "video/mp4") return new Response(data, { headers });
    headers["accept-ranges"] = "bytes";                                      // an iPhone asks for a video in parts, or not at all
    const r = byteRange(req.headers.get("range"), o.size);
    if (!r) return new Response(data, { headers });
    if (r === "bad") return new Response(null, { status: 416, headers: { "content-range": `bytes */${o.size}` } });
    return new Response((await new Response(data).arrayBuffer()).slice(r.start, r.end + 1), { status: 206, headers: { ...headers, "content-range": `bytes ${r.start}-${r.end}/${o.size}` } });
  }

  async function handle(req, { ip = "?" } = {}) {
    try {
      const path = decodeURIComponent(new URL(req.url).pathname).slice(1);
      if (path.startsWith("hub/")) return await api(req, path, ip);
      if (path === "config.js") {
        const me = await who(req);
        const forever = me && me.account !== "demo" ? (await db.all("SELECT 1 FROM objects WHERE account = ? AND path = 'api/forever'", me.account)).length > 0 : false;
        const changes = forever && (await db.all("SELECT 1 FROM objects WHERE account = ? AND path LIKE 'api/changes/%' LIMIT 1", me.account)).length > 0;
        return new Response(`window.COMPANION=${JSON.stringify({ cloud: true, paired: !!me, demo: me?.account === "demo", path: forever, changes })};`, { headers: { "content-type": "text/javascript", "cache-control": "no-store" } });
      }
      if (PATHS.some(([re]) => re.test(path))) return req.method === "GET" ? await read(req, path) : json(405, { error: "Do this on your computer." });
      if (/^(api|model)\//.test(path)) return req.method === "GET" ? json(404, { error: "not here" }) : json(405, { error: "Do this on your computer." });
      return assets(new URL(req.url).pathname);
    } catch (e) {
      if (e instanceof Refuse) return json(e.status, { error: e.message });
      if (e instanceof URIError) return json(400, { error: "bad address" });
      console.error(e.stack || e);
      return json(500, { error: "Something broke on our side." });
    }
  }
  /** Daily: codes and counters that ran out, and accounts whose computer has not called in 180 days. */
  async function sweep() {
    await db.run("DELETE FROM codes WHERE expires < ?", now());
    await db.run("DELETE FROM limits WHERE until < ?", now());
    const idle = await db.all("SELECT id FROM accounts WHERE seen < ? LIMIT 5", now() - LIMITS.idleMs);
    for (const a of idle) await erase(a.id);
    return idle.length;
  }
  return { handle, sweep };
}
