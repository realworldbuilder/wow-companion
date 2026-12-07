// The Path tab's data: the Forever character's next session. Every 15 s ask the MacBook whether the ForeverGuide
// AddOn's saved file or the plan the companion wrote (PlanData.lua) changed; copy what did into data/forever/ and
// let tools/forever.py (which borrows the ForeverGuide companion's own parser and facts) turn it into the phone's
// model. The copies and the model stay on the mini, so the page still reads when the MacBook is asleep.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile, execFileSync, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { ssh, shq } from "./ssh.mjs";
import { DATA as DATA_ROOT } from "./paths.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.join(DATA_ROOT, "forever");
const SAVED = path.join(DATA, "saved");
const MODEL = path.join(DATA, "model.json");
const FOREVER = process.env.COMPANION_FOREVER || "/Applications/World of Warcraft/_forever_";
const REPO = process.env.FOREVERGUIDE_REPO || path.join(os.homedir(), "projects", "forever-guide-addon");
const PYTHON = process.env.COMPANION_PYTHON || "/opt/homebrew/bin/python3";
const EVERY = Number(process.env.COMPANION_EVERY || 15000);
const REBUILD_EVERY = 10 * 60 * 1000;      // the guide's own facts change too; rebuild now and then regardless
const PLAN_FILE = `${FOREVER}/Interface/AddOns/ForeverGuide/PlanData.lua`;
const AUTO = process.env.COMPANION_AUTOPLAN !== "0";            // write a fresh path by itself when the game is quit
const AUTO_MAX_AGE = Number(process.env.COMPANION_AUTOPLAN_MAXAGE || 1800);   // seconds; older saves are not planned from unasked
const GAME_PROC = process.env.COMPANION_FOREVER_PROC || "_forever_/World of Warcraft.app/Contents/MacOS/[W]orld";
const PLAN_EXTRA = (process.env.COMPANION_PLAN_EXTRA || "").split(" ").filter(Boolean);   // e.g. --dry-run when testing
const WATCH_LOG = process.env.FOREVERGUIDE_WATCH_LOG || path.join(os.homedir(), "Library", "Logs", "foreverguide-watch.log");
const SAVE_RE = /\/WTF\/Account\/[^/]+\/([^/]+)\/([^/]+)\/SavedVariables\/ForeverGuide\.lua$/;

export const state = { checkedAt: null, syncedAt: null, macReachable: null, gameRunning: null, lastError: null, failures: 0, mtimes: {}, builtAt: 0, auto: {}, autoWhy: null };
export const job = { running: false, startedAt: null, endedAt: null, ok: null, message: null, key: null, auto: false };
let model = { builtAt: 0, characters: [], problems: [] };

fs.mkdirSync(SAVED, { recursive: true });
try {
  const kept = JSON.parse(fs.readFileSync(MODEL, "utf8"));
  model = kept.model; state.mtimes = kept.mtimes || {}; state.syncedAt = kept.syncedAt || null; state.auto = kept.auto || {};
  console.log(`forever: loaded ${model.characters.length} character(s) from the last sync`);
} catch { /* first run */ }

const safeKey = (realm, char) => `${realm}-${char}`.replace(/[^\w.-]+/g, "_");

function build() {
  return new Promise((resolve, reject) => {
    execFile(PYTHON, [path.join(here, "..", "tools", "forever.py"), DATA], { timeout: 30000, maxBuffer: 32 * 1024 * 1024, env: { ...process.env, FOREVERGUIDE_REPO: REPO } },
      (err, stdout, stderr) => {
        let out = null;
        try { out = JSON.parse(stdout); } catch { /* fall through */ }
        if (!out) return reject(new Error(`forever.py: ${String(stderr || err?.message || "no output").trim().split("\n").pop()}`));
        resolve(out);
      });
  });
}

async function rebuild() {
  const out = await build();
  // a file caught mid-write parses as nothing: keep the character we had
  if (!out.characters.length && model.characters.length && out.problems.length) throw new Error(out.problems[0]);
  model = out;
  state.builtAt = Date.now();
  keep();
}
function keep() { fs.writeFileSync(MODEL, JSON.stringify({ model, mtimes: state.mtimes, syncedAt: state.syncedAt, auto: state.auto })); }

// --- a fresh path at logoff ---------------------------------------------------------------------------------
// The ForeverGuide watcher (launchd com.william.foreverguide-watch) plans on its own rules (level reached, path
// nearly done, a new day). This adds one: the game was quit and the save is newer than the path. To never plan
// twice for one save, wait for the watcher's verdict on that save in its log before starting.

// What matters for "did anything happen since the last path": level, xp, quests done, the log.
export const signature = c => [c.level, c.xp, c.completedCount, c.logCount, (c.otherQuests || []).length].join("|");

// "declined" | "planning" | "planned" | "unknown": what the watcher's log says about the save written at `mtime`.
export function watcherVerdict(text, mtime, now = Date.now()) {
  const lines = String(text || "").split("\n");
  let seen = -1;
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = /^(\d\d):(\d\d):(\d\d) saved file changed/.exec(lines[i]);
    if (!m) continue;
    const d = new Date(now); d.setHours(+m[1], +m[2], +m[3], 0);
    let t = d.getTime(); if (t > now + 60000) t -= 86400000;      // a stamp from before midnight
    if (t / 1000 >= mtime - 5) seen = i;
    break;
  }
  if (seen < 0) return "unknown";
  let verdict = "unknown";
  for (const line of lines.slice(seen + 1)) {
    if (/ not planning: | plan failed| could not /.test(line)) verdict = "declined";
    else if (/ planning: /.test(line)) verdict = "planning";
    else if (/^\d\d:\d\d:\d\d plan \S+: /.test(line)) verdict = "planned";
  }
  return verdict;
}

// [action, why]: "plan" starts one, "done" marks the save handled without planning, "skip" and "wait" do nothing.
export function autoDecision({ now, gameRunning, mtime, last, planMade, sig, verdict, busy, maxAge = AUTO_MAX_AGE }) {
  if (busy) return ["wait", "a path is being written"];
  if (gameRunning !== false) return ["wait", gameRunning ? "still in game" : "MacBook away"];
  if (!mtime) return ["wait", "no save yet"];
  if (last && last.mtime === mtime && (last.ok !== false || last.tries >= 2)) return ["skip", last.why || "this save is handled"];
  const age = now / 1000 - mtime;
  if (age < 40) return ["wait", "the save is still settling"];
  if (planMade && planMade / 1000 >= mtime - 5) return ["done", "the path is newer than the save"];
  if (age > maxAge) return ["done", "the save is too old to plan from unasked"];
  if (last?.sig && last.sig === sig) return ["done", "nothing happened since the last path"];
  if (last && last.mtime === mtime && last.ok === false && now - last.at < 120000) return ["wait", "trying again shortly"];
  if (verdict === "planning" && age < 300) return ["wait", "the watcher is writing one"];
  if (verdict === "planned" && age < 180) return ["wait", "the watcher wrote one; waiting for the copy"];
  if (verdict === "unknown" && age < 90) return ["wait", "waiting for the watcher's verdict"];
  return ["plan", "you quit the game with a newer save than the path"];
}

function maybeAutoPlan() {
  if (!AUTO) return;
  const c = model.characters[0];
  if (!c) return;
  const mtime = state.mtimes[path.join(SAVED, `${c.key}.lua`)];
  const last = state.auto[c.key];
  let log = "";
  try { const b = fs.readFileSync(WATCH_LOG); log = b.subarray(Math.max(0, b.length - 6000)).toString("utf8"); } catch { /* no watcher */ }
  const made = c.plan?.made ? new Date(c.plan.made).getTime() : null;
  const sig = signature(c);
  const [action, why] = autoDecision({ now: Date.now(), gameRunning: state.gameRunning, mtime, last, planMade: made, sig, verdict: watcherVerdict(log, mtime), busy: job.running });
  if (why !== state.autoWhy && action !== "skip") console.log(`forever: auto path: ${action} (${why})`);
  state.autoWhy = why;
  if (action === "done") { state.auto[c.key] = { mtime, ok: true, sig: last?.sig, why, at: Date.now() }; keep(); }
  if (action === "plan") {
    state.auto[c.key] = { mtime, ok: null, sig, tries: (last?.mtime === mtime ? last.tries || 0 : 0) + 1, at: Date.now() };
    keep();
    startPlan(c.key, { auto: true });
  }
}

export async function tick() {
  state.checkedAt = Date.now();
  try {
    const cmd = `for f in ${shq(FOREVER)}/WTF/Account/*/*/*/SavedVariables/ForeverGuide.lua ${shq(PLAN_FILE)}; do [ -f "$f" ] && stat -f '%m %N' "$f"; done; `
      + `pgrep -f ${shq(GAME_PROC)} >/dev/null && echo RUNNING; true`;
    const lines = (await ssh(cmd)).split("\n").map(s => s.trim()).filter(Boolean);
    state.macReachable = true; state.failures = 0; state.lastError = null;
    state.gameRunning = lines.includes("RUNNING");
    let changed = false;
    for (const line of lines) {
      const m = /^(\d+) (.+)$/.exec(line);
      if (!m) continue;
      const [, mtime, file] = m;
      const save = SAVE_RE.exec(file);
      const local = save ? path.join(SAVED, `${safeKey(save[1], save[2])}.lua`) : file === PLAN_FILE ? path.join(DATA, "PlanData.lua") : null;
      if (!local || (state.mtimes[local] === Number(mtime) && fs.existsSync(local))) continue;
      const text = await ssh(`cat ${shq(file)}`, { timeout: 20000 });
      if (!text.trim()) continue;
      fs.writeFileSync(local, text);
      state.mtimes[local] = Number(mtime);
      changed = true;
    }
    if (changed) state.syncedAt = Date.now();
    if (changed || Date.now() - state.builtAt > REBUILD_EVERY) {
      await rebuild();
      if (changed) console.log(`forever: synced (${model.characters.map(c => `${c.name} ${c.level}`).join(", ")})`);
    }
    if (!state.syncedAt) state.syncedAt = Date.now();
    maybeAutoPlan();
  } catch (e) {
    if (/^ssh /.test(e.message)) { state.macReachable = false; state.gameRunning = null; }
    state.failures += 1;
    state.lastError = e.message;
    if (state.failures <= 3 || state.failures % 20 === 0) console.log(`forever: ${e.message}`);
    // the MacBook being away is no reason to serve a stale build of the guide's own facts
    if (Date.now() - state.builtAt > REBUILD_EVERY && fs.readdirSync(SAVED).length) rebuild().catch(() => {});
  }
}

export function start() {
  const loop = async () => { await tick(); setTimeout(loop, state.failures >= 3 ? EVERY * 4 : EVERY); };
  loop();
}

export function payload() {
  return {
    sync: { checkedAt: state.checkedAt, syncedAt: state.syncedAt, macReachable: state.macReachable, gameRunning: state.gameRunning, lastError: state.lastError },
    job: { ...job }, auto: { on: AUTO, why: state.autoWhy }, builtAt: model.builtAt, characters: model.characters,
  };
}

// "Write a fresh path": the same thing /fg plan does in game. `fg plan` reads the newest save on the MacBook, asks
// the AI the companion is set up with and writes PlanData.lua into the installed AddOn; the game loads it at the
// next login or /reload. About a minute.
export function startPlan(key, { auto = false } = {}) {
  if (job.running) return { error: "A path is already being written." };
  const c = model.characters.find(x => x.key === key);
  if (!c) return { error: "No such character." };
  Object.assign(job, { running: true, startedAt: Date.now(), endedAt: null, ok: null, message: null, key, auto });
  const env = { ...process.env, PATH: `${os.homedir()}/.local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin` };
  // a logoff save has an empty character block (tools/forever.py, "the logoff save"): plan from the mended copy
  let mended = "";
  try { mended = execFileSync(PYTHON, [path.join(here, "..", "tools", "forever.py"), DATA, "--mend", key], { timeout: 20000, encoding: "utf8", env: { ...process.env, FOREVERGUIDE_REPO: REPO } }).trim(); } catch (e) { console.log(`forever: could not mend the save: ${e.message.split("\n")[0]}`); }
  if (c.torn && !mended) {
    Object.assign(job, { running: false, endedAt: Date.now(), ok: false, message: "The game saved an empty character as you quit and there is no earlier save to mend it from. Log in and /reload once." });
    return { error: job.message };
  }
  if (mended) console.log(`forever: planning from the mended save ${mended}`);
  const child = spawn(PYTHON, ["-m", "foreverguide", "plan", "--character", c.name, ...(mended ? ["--saved", mended] : []), ...PLAN_EXTRA], { cwd: path.join(REPO, "companion", "src"), env, stdio: ["ignore", "pipe", "pipe"] });
  let tail = "";
  const keep = d => { tail = (tail + d).slice(-4000); };
  child.stdout.on("data", keep); child.stderr.on("data", keep);
  const timer = setTimeout(() => child.kill("SIGKILL"), 6 * 60 * 1000);
  const finish = (ok, message) => {
    clearTimeout(timer);
    if (!job.running) return;
    Object.assign(job, { running: false, endedAt: Date.now(), ok, message });
    console.log(`forever: ${auto ? "auto " : ""}plan for ${c.name} ${ok ? "written" : "failed: " + message}`);
    const a = state.auto[key];
    if (auto && a) { a.ok = ok; a.at = Date.now(); a.why = ok ? "written when you quit the game" : message; keep(); }
    else if (ok) { state.auto[key] = { mtime: state.mtimes[path.join(SAVED, `${key}.lua`)], ok: true, sig: signature(c), why: "you wrote one by hand", at: Date.now() }; keep(); }
    tick().catch(() => {});
  };
  child.on("error", e => finish(false, e.message));
  child.on("close", code => {
    const lines = tail.trim().split("\n").filter(Boolean);
    if (code === 0) return finish(true, null);
    finish(false, (lines.reverse().find(l => /error|failed|could not|no /i.test(l)) || lines[0] || `exit ${code}`).slice(0, 300));
  });
  return { ok: true };
}
