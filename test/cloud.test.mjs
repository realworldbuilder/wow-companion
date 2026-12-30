import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { localHub } from "../cloud/local.mjs";
import { LIMITS } from "../cloud/hub.mjs";
import { scrub, pictures } from "../lib/cloud.mjs";

function rig() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hub-")), clock = { t: 1e12 };
  const hub = localHub({ dir, publicDir: path.join(dir, "none"), now: () => clock.t });
  const go = async (method, p, { token, body, raw, ip = "1.1.1.1", headers = {} } = {}) => {
    const r = await hub.handle(new Request(`https://hub.test/${p}`, { method, headers: { "x-companion": "1", ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body: raw ?? (body ? JSON.stringify(body) : undefined) }), { ip });
    const text = await r.text(); let j = null; try { j = JSON.parse(text); } catch { /* not json */ }
    return { status: r.status, j, headers: r.headers };
  };
  const player = async ip => { const pc = (await go("POST", "hub/new", { ip })).j.token; const { code } = (await go("POST", "hub/pair", { token: pc })).j; const phone = (await go("POST", "hub/claim", { body: { code }, ip })).j.token; return { pc, phone, code }; };
  return { dir, clock, hub, go, player };
}
const list = who => JSON.stringify({ characters: [{ key: who }] });

test("a phone reads its own computer's characters and nobody else's", async () => {
  const { go, player } = rig(), a = await player("1.1.1.1"), b = await player("2.2.2.2");
  for (const [p, n] of [[a, "A"], [b, "B"]]) assert.equal((await go("PUT", "hub/o/api/characters", { token: p.pc, raw: list(n) })).status, 200);
  assert.equal((await go("GET", "api/characters", { token: a.phone })).j.characters[0].key, "A");
  assert.equal((await go("GET", "api/characters", { token: b.phone })).j.characters[0].key, "B");
  assert.equal((await go("GET", "api/characters")).status, 401);
  assert.equal((await go("GET", "api/characters", { token: "p_" + "0".repeat(64) })).status, 401);
});
test("a code works once, runs out, and guessing is stopped", async () => {
  const { go, player, clock } = rig(), a = await player("1.1.1.1");
  assert.equal((await go("POST", "hub/claim", { body: { code: a.code }, ip: "3.3.3.3" })).status, 404);
  const { code } = (await go("POST", "hub/pair", { token: a.pc })).j;
  clock.t += LIMITS.codeMs + 1;
  assert.equal((await go("POST", "hub/claim", { body: { code }, ip: "4.4.4.4" })).status, 404);
  let last; for (let i = 0; i < 11; i++) last = await go("POST", "hub/claim", { body: { code: "AAAA2222" }, ip: "5.5.5.5" });
  assert.equal(last.status, 429);
});
test("a phone cannot write, and only files the app uses are taken", async () => {
  const { go, player } = rig(), a = await player();
  assert.equal((await go("PUT", "hub/o/api/characters", { token: a.phone, raw: list("X") })).status, 403);
  assert.equal((await go("POST", "hub/pair", { token: a.phone })).status, 403);
  assert.equal((await go("PUT", "hub/o/index.html", { token: a.pc, raw: "<script>" })).status, 415);
  assert.equal((await go("PUT", "hub/o/portrait/x.png", { token: a.pc, raw: "<script>" })).status, 415);
  assert.equal((await go("PUT", "hub/o/api/characters", { token: a.pc, raw: "nope" })).status, 415);
  const plain = await go("DELETE", "hub/account", { headers: { cookie: `companion=${a.phone}`, "x-companion": "" } });
  assert.equal(plain.status, 400);
});
test("commit drops what is gone; delete leaves nothing behind", async () => {
  const { go, player, dir } = rig(), a = await player();
  await go("PUT", "hub/o/api/characters", { token: a.pc, raw: list("A") });
  await go("PUT", "hub/o/api/character/Old", { token: a.pc, raw: "{}" });
  await go("POST", "hub/commit", { token: a.pc, body: { paths: ["api/characters"] } });
  assert.equal((await go("GET", "api/character/Old", { token: a.phone })).status, 404);
  assert.equal(fs.readdirSync(path.join(dir, "files")).length, 1);
  assert.equal((await go("DELETE", "hub/account", { token: a.phone })).status, 200);
  assert.equal(fs.readdirSync(path.join(dir, "files")).length, 0);
  assert.equal((await go("GET", "api/characters", { token: a.phone })).status, 401);
  assert.equal((await go("POST", "hub/pair", { token: a.pc })).status, 401);
});
test("an account nobody has used for 180 days is erased", async () => {
  const { go, player, clock, hub } = rig(), a = await player();
  clock.t += LIMITS.idleMs + 1;
  assert.equal(await hub.sweep(), 1);
  assert.equal((await go("GET", "api/characters", { token: a.phone })).status, 401);
});
test("other players and this computer stay home", () => {
  const d = { takenAt: 5, hero: "/shots/a.jpg", backdrop: "/shots/a.jpg", portrait: "/portrait/x.png", sync: { where: "williams-mac:/Applications" }, stories: [{ text: "Healen said hi" }], chapters: { a: "Healen" },
    model: { meta: {}, journal: [{ day: "d", entries: [
      { kind: "chat", self: false, speaker: "Healen", title: "hi" }, { kind: "chat", self: true, speaker: "Me", title: "hello" },
      { kind: "group", title: "Grouped with Healen", text: "Priest, level 52" }, { kind: "photo", title: "A picture", shot: "/shots/a.jpg", shotStamp: "1" }] }] } };
  const out = JSON.stringify(scrub(d));
  for (const bad of ["Healen", "williams-mac", "/shots/"]) assert.ok(!out.includes(bad), bad);
  assert.match(out, /Grouped with a Priest/); assert.match(out, /hello/);
  assert.match(JSON.stringify(scrub(d, { shots: true })), /shots/);
});
test("clips stay home unless asked for, and the hub sends a video in parts", async () => {
  const d = { model: { meta: {}, journal: [{ day: "d", entries: [{ kind: "level", title: "Reached level 12", clip: "/clips/1798604489-level.mp4" }] }] } };
  assert.ok(!JSON.stringify(scrub(d, { shots: true })).includes("/clips/"));
  const sent = JSON.stringify(scrub(d, { clips: true }));
  assert.deepEqual([...pictures(new Map([["x", sent]])).keys()], ["clips/1798604489-level.mp4", "clips/1798604489-level.jpg"]);
  const { go, player, hub } = rig(), a = await player(), p = "clips/1798604489-level.mp4", mp4 = Buffer.from("\0\0\0\x18ftypisom0123456789", "latin1");
  assert.equal((await go("PUT", `hub/o/${p}`, { token: a.pc, raw: "<script>alert(1)</script>" })).status, 415);
  assert.equal((await go("PUT", `hub/o/${p}`, { token: a.pc, raw: mp4 })).status, 200);
  const get = range => hub.handle(new Request(`https://hub.test/${p}`, { headers: { authorization: `Bearer ${a.phone}`, ...(range ? { range } : {}) } }));
  assert.equal((await get()).status, 200);
  const part = await get("bytes=4-7");
  assert.equal(part.status, 206); assert.equal(await part.text(), "ftyp"); assert.equal(part.headers.get("content-range"), `bytes 4-7/${mp4.length}`);
  assert.equal((await get("bytes=900-")).status, 416);
});
