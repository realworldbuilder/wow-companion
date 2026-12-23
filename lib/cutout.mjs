// The character standing free of the backdrop, for the app's hero art: tools/cutout.py keys out the flat colour a
// Mogshot or Transmogify still is drawn on. Cached by source file and its mtime; one cut at a time.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { DATA } from "./paths.mjs";

const DIR = path.join(DATA, "portraits");
const TOOL = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "tools", "cutout.py");
const PYTHON = process.env.COMPANION_PYTHON || "python3";
const inflight = new Map();

// src: a PNG on disk → { file } of the cut, or null when the cut fails (no Pillow, odd image)
export function cutout(src) {
  let st;
  try { st = fs.statSync(src); } catch { return Promise.resolve(null); }
  const id = crypto.createHash("sha1").update(`${src}:${st.mtimeMs}:${st.size}`).digest("hex").slice(0, 16);
  const out = path.join(DIR, `cut-${id}.png`);
  if (fs.existsSync(out)) return Promise.resolve({ file: out });
  if (inflight.has(id)) return inflight.get(id);
  fs.mkdirSync(DIR, { recursive: true });
  const job = new Promise(resolve => {
    execFile(PYTHON, [TOOL, src, out + ".tmp.png"], { timeout: 60000 }, err => {
      inflight.delete(id);
      if (err) { console.log(`cutout ${path.basename(src)}: ${err.message.split("\n")[0]}`); return resolve(null); }
      fs.renameSync(out + ".tmp.png", out);
      resolve({ file: out });
    });
  });
  inflight.set(id, job);
  return job;
}
