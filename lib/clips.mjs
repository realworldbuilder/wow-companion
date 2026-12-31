// Clips: a few seconds of the player's own recording, behind the moment it shows. Off until ALTSTAR_RECORDINGS names the
// folder their recorder (OBS) saves to, on the computer that runs the game. The journal says when a moment happened and
// the recording when it began, so the seconds are found by the clock. Needs ffmpeg and ffprobe there (and here in ssh mode).
// The recording is only read. What is kept is DATA/clips/<time>-<kind>.mp4 and a .jpg: the middle of the frame, upright,
// without the bottom seventh. The game's bars and the chat box usually sit outside that, so they are not in the file. There
// is no sound, so nobody's voice is either. Names over heads in the middle do show.
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { DATA } from "./paths.mjs";
import { ssh, shq, MAC } from "./ssh.mjs";
import { clipCandidates } from "./moments.mjs";

const DIR = path.join(DATA, "clips"), INDEX = path.join(DIR, "index.json");
const FOLDER = process.env.COMPANION_RECORDINGS || "";
const FFMPEG = process.env.COMPANION_FFMPEG || "ffmpeg", FFPROBE = FFMPEG.replace(/ffmpeg(?=(\.exe)?$)/i, "ffprobe");
const TZ = process.env.COMPANION_TZ || Intl.DateTimeFormat().resolvedOptions().timeZone;
const VIDEO = /\.(mkv|mp4|mov|flv|ts|m4v)$/i;
const EVERY = 60000, KEEP = 80, TRIES = 3;
export const FILE = /^\d{9,11}-[a-z]+\.(mp4|jpg)$/;
export const on = !!FOLDER;

// seconds kept before and after: a kill is worth its lead-up, a level is the flash and the banner
const SPAN = { boss: [7, 3], death: [8, 1.5], level: [4.5, 1.8], loot: [3, 4], achievement: [3, 4], zone: [2, 6], dungeon: [2, 6], mount: [3, 4], photo: [-1, 7] };   // a picture is taken on arrival, with the UI out of sight: begin just after it
const PEAK = .4;                                                          // the still: just after it happened
// Both clocks drop the part of a second, and a recorder takes a moment to begin, so things show up a little early in the file.
const EARLY = .7;

/** "2026-12-29 20-21-24" on the clock of `tz` → seconds since 1970. */
export function wallClock(y, mo, d, h, mi, s, tz) {
  const want = Date.UTC(y, mo - 1, d, h, mi, s);
  const shown = at => { const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric", hourCycle: "h23" }).formatToParts(new Date(at)).map(x => [x.type, Number(x.value)])); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second); };
  let at = want; for (let i = 0; i < 2; i++) at += want - shown(at);
  return at / 1000;
}
/** When a recording began. OBS puts it in the name (a replay buffer's name is when it was saved, so its end); the time
 *  inside the file settles which hour that was. A file renamed to anything else goes by the time inside it. */
export function startOf(name, { duration, created, tz = TZ }) {
  const m = /(\d{4})-(\d\d)-(\d\d)[ _T](\d\d)-(\d\d)-(\d\d)/.exec(name);
  const inside = created ? Date.parse(created) / 1000 : NaN;
  if (!m) return Number.isNaN(inside) ? null : inside;
  const named = wallClock(...m.slice(1).map(Number), tz) - (/^replay/i.test(name) ? duration : 0);
  const off = Math.abs(inside - named), hour = off % 3600;
  return off < 86400 && Math.min(hour, 3600 - hour) < 5 ? inside : named;   // a clock in another time zone, not another day
}
/** The recording that was running for the whole of a moment, and the seconds of it to keep. */
export function placeOf(moment, recordings) {
  const [before, after] = SPAN[moment.kind] || [4, 4];
  for (const r of recordings) {
    const at = moment.t - r.start - EARLY;
    if (at < 1 || at + after > r.duration) continue;
    const from = Math.max(0, at - before);
    return { file: r.file, from, to: at + after, peak: Math.max(0, at - from) + PEAK };
  }
  return null;
}
/** Seconds of a clip that did not move, from ffmpeg's freezedetect lines. */
export function frozenSeconds(log, length) {
  let sum = 0, open = null;
  for (const [, what, v] of log.matchAll(/freeze_(start|duration): ([\d.]+)/g)) if (what === "start") open = Number(v); else { sum += Number(v); open = null; }
  return sum + (open == null ? 0 : Math.max(0, length - open));
}

const run = (cmd, args, opts = {}) => new Promise((ok, no) => execFile(cmd, args, { maxBuffer: 64e6, timeout: 180000, ...opts }, (e, out, err) => {
  if (!e) return ok({ out, err: String(err) });
  no(new Error(e.code === "ENOENT" ? `${path.basename(cmd)} is not installed (ALTSTAR_FFMPEG can point at it)` : String(err).trim().split("\n").pop() || e.message));
}));
// the game's computer: this one, or the Mac it is played on. Over there the recording is only copied from, never encoded.
const far = !!MAC, FAR_PATH = "PATH=/opt/homebrew/bin:/usr/local/bin:$PATH", farFolder = () => FOLDER.startsWith("~/") ? `"$HOME"/${shq(FOLDER.slice(2))}` : shq(FOLDER);
async function list() {
  if (far) {
    const out = await ssh(`date +%s; cd ${farFolder()} && for f in *; do [ -f "$f" ] && stat -f '%m %z %N' "$f"; done; pwd`);
    const lines = out.trim().split("\n"), now = Number(lines[0]), dir = lines.at(-1);
    return lines.slice(1, -1).map(l => /^(\d+) (\d+) (.+)$/.exec(l)).filter(m => m && VIDEO.test(m[3])).map(m => ({ file: `${dir}/${m[3]}`, mark: `${m[1]}:${m[2]}`, idle: now - m[1] }));
  }
  const dir = FOLDER.replace(/^~(?=[\\/])/, () => process.env.HOME || process.env.USERPROFILE || "~");
  return fs.readdirSync(dir).filter(f => VIDEO.test(f)).map(f => { const file = path.join(dir, f), s = fs.statSync(file); return { file, mark: `${Math.floor(s.mtimeMs / 1000)}:${s.size}`, idle: (Date.now() - s.mtimeMs) / 1000 }; });
}
async function probe(file) {
  const args = ["-v", "error", "-show_entries", "format=duration:format_tags=creation_time", "-of", "json"];
  const out = far ? await ssh(`${FAR_PATH} ffprobe ${args.map(shq).join(" ")} ${shq(file)}`, { timeout: 20000 }) : (await run(FFPROBE, [...args, file])).out;
  const f = JSON.parse(out).format || {}, duration = Number(f.duration) || 0;
  return { duration, start: duration ? startOf(path.basename(file), { duration, created: f.tags?.creation_time }) : null };
}
// The seconds as recorded, on the recording's own clock (-copyts): a copy starts at the picture before the one asked for.
async function piece({ file, from, to }, dest) {
  const args = ["-v", "error", "-y", "-ss", from.toFixed(3), "-copyts", "-i", file, "-to", to.toFixed(3), "-map", "0:v:0", "-an", "-c", "copy", "-f", "matroska"];
  if (far) fs.writeFileSync(dest, await ssh(`${FAR_PATH} nice -n 15 ffmpeg ${args.map(shq).join(" ")} -`, { binary: true, timeout: 60000, maxBuffer: 400e6 }));
  else await run(FFMPEG, [...args, dest]);
}
export async function cut(place, id, dir = DIR) {
  const raw = path.join(dir, `${id}.part.mkv`), tmp = path.join(dir, `${id}.part.mp4`), out = path.join(dir, `${id}.mp4`), length = place.to - place.from;
  try {
    await piece(place, raw);
    const look = `trim=${place.from.toFixed(3)}:${place.to.toFixed(3)},setpts=PTS-STARTPTS,crop='min(iw,ih*.86*9/16)':'ih*.86':(iw-ow)/2:0,scale=-2:'min(1280,ih)',fps=30,freezedetect=n=0.004:d=1.5`;
    const { err } = await run(FFMPEG, ["-y", "-copyts", "-i", raw, "-vf", look, "-an", "-map_metadata", "-1", "-c:v", "libx264", "-preset", "medium", "-crf", "22", "-maxrate", "3M", "-bufsize", "6M", "-pix_fmt", "yuv420p", "-movflags", "+faststart", tmp]);
    if (frozenSeconds(err, length) > length / 2) return "frozen";           // the recorder lost the game window
    await run(FFMPEG, ["-v", "error", "-y", "-ss", Math.min(place.peak, length - .1).toFixed(3), "-i", tmp, "-frames:v", "1", "-update", "1", "-q:v", "3", path.join(dir, `${id}.jpg`)]);
    fs.renameSync(tmp, out);
    return "ok";
  } finally { fs.rmSync(raw, { force: true }); fs.rmSync(tmp, { force: true }); }
}

let index = { recordings: {}, clips: {} };
if (on) { fs.mkdirSync(DIR, { recursive: true }); try { index = { ...index, ...JSON.parse(fs.readFileSync(INDEX, "utf8")) }; } catch { /* first run */ }
  for (const [id, how] of Object.entries(index.clips)) if (how === "ok" && !fs.existsSync(path.join(DIR, `${id}.mp4`))) delete index.clips[id]; }
const save = () => fs.writeFileSync(INDEX, JSON.stringify(index));
const idOf = e => `${e.t}-${e.kind}`;
/** The address of a journal entry's clip, or null. */
export const clipFor = e => on && index.clips[idOf(e)] === "ok" ? `/clips/${idOf(e)}.mp4` : null;
export function clipFile(name) { const f = path.join(DIR, name); return on && FILE.test(name) && fs.existsSync(f) ? f : null; }

/** Cut what the stories could show and do not have yet. → true when there is a new one. */
export async function tick(models) {
  const groups = models.flatMap(clipCandidates).map(es => es.slice(0, TRIES)).filter(es => !es.some(e => index.clips[idOf(e)] === "ok") && es.some(e => !index.clips[idOf(e)]));
  if (!groups.length) return false;
  const recordings = [], known = {};
  for (const { file, mark, idle } of await list()) {
    if (idle < 45) continue;                                                // still recording
    let r = index.recordings[file];
    if (r?.mark !== mark) try { r = { mark, ...await probe(file) }; } catch (e) { if (/not installed|not found|timed out/.test(e.message)) throw e; r = { mark, start: null }; }
    known[file] = r;
    if (r.start != null) recordings.push({ file, ...r });
  }
  index.recordings = known;
  let made = false;
  for (const es of groups) for (const e of es) {
    const id = idOf(e), place = index.clips[id] ? null : placeOf(e, recordings);
    if (!place) continue;
    index.clips[id] = await cut(place, id);
    console.log(`clips: ${id} ${index.clips[id]}`);
    if (index.clips[id] === "ok") { made = true; break; }
  }
  const old = Object.keys(index.clips).sort((a, b) => parseInt(b) - parseInt(a)).slice(KEEP);
  for (const id of old) { delete index.clips[id]; for (const x of ["mp4", "jpg"]) fs.rmSync(path.join(DIR, `${id}.${x}`), { force: true }); }
  save();
  return made;
}
/** models() → every character's model now; changed() is called when a new clip is ready. */
export function start(models, changed) {
  if (!on) return;
  let said = "";
  const loop = async () => {
    try { if (await tick(models())) changed(); said = ""; }
    catch (e) { if (e.message !== said) console.log(`clips: ${said = e.message}`); }
    setTimeout(loop, EVERY).unref();
  };
  setTimeout(loop, 5000).unref();
}
