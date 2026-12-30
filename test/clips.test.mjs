import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
delete process.env.COMPANION_MAC;
const { startOf, wallClock, placeOf, frozenSeconds, cut, FILE } = await import("../lib/clips.mjs");
const { momentsFor, clipCandidates } = await import("../lib/moments.mjs");

const NAME = "2026-12-29 20-21-24.mov", BEGAN = Date.parse("2026-12-30T01:21:24Z") / 1000, tz = "America/New_York";
test("a recording's start comes from its name, and the time inside settles the hour", () => {
  assert.equal(wallClock(2026, 7, 1, 12, 0, 0, tz), Date.parse("2026-07-01T16:00:00Z") / 1000);
  assert.equal(startOf(NAME, { duration: 60, tz }), BEGAN);
  assert.equal(startOf(NAME, { duration: 60, created: "2026-12-30T01:21:24.000000Z", tz: "America/Los_Angeles" }), BEGAN);
  assert.equal(startOf(NAME, { duration: 60, created: "2027-03-01T09:00:00Z", tz }), BEGAN, "a copy made later keeps its name's time");
  assert.equal(startOf("Replay 2026-12-29 20-21-24.mkv", { duration: 30, tz }), BEGAN - 30);
  assert.equal(startOf("uldaman.mp4", { duration: 60, created: "2026-12-30T01:21:24Z", tz }), BEGAN);
  assert.equal(startOf("uldaman.mp4", { duration: 60, tz }), null);
});
test("a moment is found only in a recording that covers it", () => {
  const recs = [{ file: "a", start: 1000, duration: 100 }, { file: "b", start: 2000, duration: 100 }];
  const p = placeOf({ kind: "boss", t: 2050 }, recs);
  assert.equal(p.file, "b"); assert.ok(p.from < 43 && p.to > 50 && p.to - p.from === 10);
  for (const t of [999, 1099, 1500, 2100]) assert.equal(placeOf({ kind: "level", t }, recs), null, String(t));
  assert.equal(placeOf({ kind: "boss", t: 2004 }, recs).from, 0);
});
test("a picture that stood still is counted, also to the end", () => {
  assert.equal(frozenSeconds("freeze_start: 1\nfreeze_duration: 2\nfreeze_end: 3\nfreeze_start: 4", 10), 8);
  assert.equal(frozenSeconds("", 10), 0);
});
test("only our own file names are served", () => {
  assert.ok(FILE.test("1798604489-level.mp4"));
  for (const bad of ["index.json", "../cloud.json", "1798604489-level.part.mp4", "1798604489-level.mkv"]) assert.ok(!FILE.test(bad), bad);
});
test("a slide plays the newest of its moments that has a clip, and stays as it was without one", () => {
  const e = (t, title, more) => ({ kind: "level", t, title, zone: "Dun Morogh", ...more });
  const model = clip => ({ character: { level: 12 }, journal: [{ day: "Tuesday, December 29, 2026", entries: [e(300, "Reached level 12"), e(200, "Reached level 11", clip && { clip }), { kind: "chat", t: 250, title: "hi" }] }] });
  assert.equal(momentsFor(model("/clips/x.mp4")).slides[0].clip, "/clips/x.mp4");
  assert.ok(!JSON.stringify(momentsFor(model())).includes("clip"));
  assert.deepEqual(clipCandidates(model()).map(es => es.map(x => x.t)), [[300, 200]]);
  assert.deepEqual(clipCandidates(null), []);
});
const has = (() => { try { execFileSync("ffmpeg", ["-version"], { stdio: "ignore" }); return true; } catch { return false; } })();
test("ffmpeg cuts an upright, silent clip and refuses a frozen one", { skip: !has && "ffmpeg is not installed" }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "clips-"));
  const make = (src, f) => execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", src, "-f", "lavfi", "-i", "sine", "-t", "12", "-g", "90", "-c:v", "libx264", "-c:a", "aac", path.join(dir, f)]);
  make("testsrc2=s=1280x720:r=30", "a.mkv"); make("color=gray:s=1280x720:r=30", "b.mkv");
  const place = f => ({ file: path.join(dir, f), from: 4.2, to: 8.2, peak: 2 });
  assert.equal(await cut(place("a.mkv"), "1-level", dir), "ok");
  const { streams, format } = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", path.join(dir, "1-level.mp4")]));
  assert.equal(streams.length, 1); assert.ok(streams[0].height > streams[0].width); assert.ok(Math.abs(format.duration - 4) < .2, format.duration);
  assert.ok(fs.statSync(path.join(dir, "1-level.jpg")).size > 1000);
  assert.equal(await cut(place("b.mkv"), "2-level", dir), "frozen");
  assert.deepEqual(fs.readdirSync(dir).sort(), ["1-level.jpg", "1-level.mp4", "a.mkv", "b.mkv"]);
});
