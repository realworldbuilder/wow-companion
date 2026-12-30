// The share picture's rules that need no browser: what it may show, how words fit, and which way it leaves the phone.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

function load(extra = {}) {
  const toasts = [];
  const ctx = vm.createContext({ toast: t => toasts.push(t), window: {}, navigator: {}, ...extra });
  vm.runInContext(fs.readFileSync(new URL("../app/share.js", import.meta.url), "utf8"), ctx);
  return { ctx, toasts };
}
const { ctx } = load();

test("a shared screenshot never shows more than the slide did", () => {
  for (const [iw, ih] of [[1920, 1080], [3440, 1440], [1024, 768], [800, 1600]]) for (const [bw, bh] of [[390, 743], [320, 500], [1440, 790]]) {
    const p = ctx.shotCrop(iw, ih, bw, bh, 1080, 1690);
    // the slide: cover, then scale(1.42) about 50% 52%
    const s = Math.max(bw / iw, bh / ih), at = (v, box, img, o) => img / 2 + (box * o + (v - box * o) / 1.42 - box / 2) / s;
    const seen = { l: at(0, bw, iw, .5), r: at(bw, bw, iw, .5), t: at(0, bh, ih, .52), b: at(bh, bh, ih, .52) }, e = 1e-6;
    assert.ok(p.x >= seen.l - e && p.x + p.w <= seen.r + e && p.y >= seen.t - e && p.y + p.h <= seen.b + e, `${iw}x${ih} in ${bw}x${bh}`);
    assert.ok(Math.abs(p.w / p.h - 1080 / 1690) < 1e-9, "not stretched");
  }
});

test("words wrap, long words break, and the cut is marked", () => {
  const len = s => [...s].length, wrap = (t, w, n) => [...ctx.wrapLines(t, w, n, len)];
  assert.deepEqual(wrap("three bosses down", 12, 3), ["three bosses", "down"]);
  assert.deepEqual(wrap("one two three four", 5, 2), ["one", "two…"]);
  assert.deepEqual(wrap("abcdefghij", 4, 3), ["abcd", "efgh", "ij"]);
  assert.deepEqual(wrap("", 10, 3), []);
});

test("the file name is the character and the kind of news", () => {
  assert.equal(ctx.shareName({ name: "Zoë", key: "Zoë-SecretRealm" }, { kind: "level" }), "Zoë-level.jpg");
  assert.equal(ctx.shareName({ name: "../a b" }, { kind: "boss" }), "-a-b-boss.jpg");
});

const named = name => Object.assign(new Error(name), { name });
const doc = app => ({ documentElement: { classList: { contains: c => app && c === "in-app" } } });
test("the share sheet: shared, closed, or a fresh tap needed", async () => {
  for (const [err, want] of [[null, "shared"], ["AbortError", "closed"], ["NotAllowedError", "again"]]) {
    let sent;
    const { ctx } = load({ document: doc(false), navigator: { canShare: () => true, share: async d => { sent = d; if (err) throw named(err); } } });
    assert.equal(await ctx.sendPicture({ name: "a.jpg" }), want);
    assert.deepEqual(Object.keys(sent), ["files"], "the picture alone: no link, no text");
  }
});
test("an iPhone app from before sharing says so instead of loading the picture over the page", async () => {
  assert.equal(await load({ document: doc(true) }).ctx.sendPicture({ name: "a.jpg" }), "old");
});
test("the iPhone app gets the picture alone, and its own sheet", async () => {
  let got; const handler = { postMessage: async m => { got = m; return false; } };
  const FileReader = class { readAsDataURL() { this.result = "data:image/jpeg;base64,AAAA"; this.onload(); } };
  const { ctx } = load({ window: { webkit: { messageHandlers: { share: handler } } }, FileReader, navigator: { canShare: () => { throw new Error("not this way"); } } });
  assert.equal(await ctx.sendPicture({}), "closed");
  assert.deepEqual({ ...got }, { image: "AAAA" });
});
