// The character in 3D, for the Keys tab's character screen: Mogshot's GLB export (wow-creator-suite) of the character
// standing, in the gear the app already knows, one idle loop. The look comes from the MOG2 code (retail), or for a
// Forever character from looks.json's "code" (the barber choices the add-on has not captured) with today's gear laid
// over it. Cached by spec; one build at a time; a failure is remembered for five minutes.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { execFile } from "node:child_process";
import { DATA } from "./paths.mjs";

const DIR = path.join(DATA, "models");
const MOGSHOT = process.env.COMPANION_MOGSHOT || path.join(os.homedir(), "projects", "wow-creator-suite");
// Where each game's client is, for Mogshot: both read over ssh from the MacBook, where the game is played. (The mini's
// SSD copy is out of reach: macOS does not let a launchd job open the external drive.) The first build reads the
// archive indexes, about a minute; Mogshot caches them, so a change of gear after that takes seconds.
const CLIENTS = {
  forever: { wow: process.env.COMPANION_WOW_FOREVER || "williams-macbook-pro-2:/Applications/World of Warcraft", product: "wowf" },
  retail: { wow: process.env.COMPANION_WOW_RETAIL || "williams-macbook-pro-2:/Applications/World of Warcraft", product: "wow" },
};
// The slots Mogshot dresses; rings, neck and trinkets do not show on the model.
const DRESSED = ["head", "shoulder", "back", "chest", "shirt", "tabard", "wrist", "hands", "waist", "legs", "feet", "mainHand", "offHand"];

let looks = {};
try { looks = JSON.parse(fs.readFileSync(path.join(DATA, "looks.json"), "utf8")); } catch { /* none */ }

const failed = new Map();
let queue = Promise.resolve();

export function specFor(key, c) {
  const code = c.entry?.mog?.code || looks[key]?.code;
  if (!code) return null;
  const spec = { character: code, pose: "Stand", animations: ["Stand"], fps: 30 };
  if (looks[key]?.choices && !(code.split(";")[6] || "").length) spec.choices = looks[key].choices;
  if (c.game === "forever") {
    // the code is a look; what he wears today is the app's gear
    const gear = {};
    for (const g of c.model?.gear || []) if (DRESSED.includes(g.slot) && g.itemId) gear[g.slot] = g.itemId;
    if (Object.keys(gear).length) spec.gear = gear;
  }
  return spec;
}

// → { file } or null
export function model3d(key, c) {
  const spec = c && specFor(key, c);
  if (!spec) return Promise.resolve(null);
  const game = c.game === "forever" ? "forever" : "retail";
  const id = crypto.createHash("sha1").update(JSON.stringify([game, spec])).digest("hex").slice(0, 16);
  const file = path.join(DIR, `${id}.glb`);
  if (fs.existsSync(file)) return Promise.resolve({ file });
  if ((failed.get(id) || 0) > Date.now() - 5 * 60 * 1000) return Promise.resolve(null);
  const job = queue.then(() => build(spec, game, file)).then(ok => {
    if (!ok) failed.set(id, Date.now());
    return ok ? { file } : null;
  });
  queue = job.catch(() => {});
  return job;
}

function build(spec, game, file) {
  if (fs.existsSync(file)) return Promise.resolve(true);
  fs.mkdirSync(DIR, { recursive: true });
  const specFile = `${file}.json`;
  fs.writeFileSync(specFile, JSON.stringify([{ ...spec, out: path.basename(file) }]));
  const { wow, product } = CLIENTS[game];
  return new Promise(resolve => {
    execFile(process.execPath, [path.join(MOGSHOT, "bin", "mogshot.mjs"), "export", specFile, "--wow", wow, "--product", product],
      { cwd: MOGSHOT, timeout: 240000, maxBuffer: 1 << 20 }, (err, stdout) => {
        fs.rmSync(specFile, { force: true });
        const ok = !err && fs.existsSync(file);
        if (!ok) console.log(`model ${path.basename(file)}: ${(err?.message || stdout || "no file").split("\n")[0]}`);
        resolve(ok);
      });
  });
}
