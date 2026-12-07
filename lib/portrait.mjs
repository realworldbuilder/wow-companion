// The character's picture from their MOG2 code, drawn by Transmogify (Mogshot's retail dressing room on :4190).
// looks.json can add the barber choices the addon has not captured yet. Cached by spec; a failure is remembered
// for five minutes so the phone does not hammer a server whose MacBook link is down.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { request } from "./http.mjs";
import { DATA as DATA_ROOT } from "./paths.mjs";

const DATA = DATA_ROOT;
const DIR = path.join(DATA, "portraits");
const TRANSMOGIFY = process.env.COMPANION_TRANSMOGIFY || "http://127.0.0.1:4190";
fs.mkdirSync(DIR, { recursive: true });

let looks = {};
try { looks = JSON.parse(fs.readFileSync(path.join(DATA, "looks.json"), "utf8")); } catch { /* none */ }

const failed = new Map();
const inflight = new Map();

export function specFor(key, code) {
  const spec = { character: code, pose: "Stand", size: "square", backdrop: "#0b0d14" };
  const look = looks[key];
  if (look?.choices && !(code.split(";")[6] || "").length) spec.choices = look.choices;
  if (look?.camera) spec.camera = look.camera;
  return spec;
}

// → { file } or null
export function portrait(key, code) {
  if (!code) return Promise.resolve(null);
  const spec = specFor(key, code);
  const id = crypto.createHash("sha1").update(JSON.stringify(spec)).digest("hex").slice(0, 16);
  const file = path.join(DIR, `${id}.png`);
  if (fs.existsSync(file)) return Promise.resolve({ file });
  if ((failed.get(id) || 0) > Date.now() - 5 * 60 * 1000) return Promise.resolve(null);
  if (inflight.has(id)) return inflight.get(id);
  const job = (async () => {
    try {
      const res = await request(`${TRANSMOGIFY}/api/render`, { method: "POST", body: JSON.stringify({ spec }), timeout: 60000 });
      if (!res.ok) throw new Error(`render ${res.status} ${res.body.toString().slice(0, 120)}`);
      const data = JSON.parse(res.body.toString());
      if (!data.url) throw new Error("no url");
      const png = await request(`${TRANSMOGIFY}${data.url}`, { timeout: 20000 });
      if (!png.ok) throw new Error(`png ${png.status}`);
      fs.writeFileSync(file, png.body);
      failed.delete(id);
      return { file };
    } catch (e) {
      failed.set(id, Date.now());
      console.log(`portrait ${key}: ${e.message}`);
      return null;
    } finally { inflight.delete(id); }
  })();
  inflight.set(id, job);
  return job;
}
