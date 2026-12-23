// Rambleon's chapter writer, borrowed. Rambleon runs on the MacBook, whose Claude CLI login expired on 21 Oct 2026;
// this server runs under launchd on the mini, where the CLI's login is kept fresh. The MacBook's stand-in `claude`
// (contrib/rambleon-claude) posts the CLI arguments and stdin here and prints what comes back.
// Locked down: only this computer and the MacBook's tailnet address, a shared key, and never with tools.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { DATA } from "./paths.mjs";

const LOCAL_CLAUDE = path.join(os.homedir(), ".local", "bin", "claude");
const CLAUDE = process.env.COMPANION_CLAUDE || (fs.existsSync(LOCAL_CLAUDE) ? LOCAL_CLAUDE : "claude");
const KEY_FILE = path.join(DATA, "writer.key");
const ALLOWED = new Set(["127.0.0.1", "::1", ...(process.env.COMPANION_WRITER_PEERS || "").split(",").map(s => s.trim()).filter(Boolean)]);

export function writerKey() {
  if (!fs.existsSync(KEY_FILE)) fs.writeFileSync(KEY_FILE, crypto.randomBytes(24).toString("hex") + "\n", { mode: 0o600 });
  return fs.readFileSync(KEY_FILE, "utf8").trim();
}

function same(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

// args must be a print-mode call with tools switched off: a writer, not an agent.
function allowedArgs(args) {
  if (!Array.isArray(args) || args.some(a => typeof a !== "string")) return "args must be strings";
  if (!args.includes("-p")) return "print mode (-p) only";
  const t = args.indexOf("--tools");
  if (t < 0 || args[t + 1] !== "") return 'only with --tools ""';
  if (args.some(a => /^--(dangerously|permission-mode|allowedTools|allowed-tools|mcp-config|add-dir|settings|plugin-dir)/.test(a))) return "flag not allowed";
  return null;
}

export function writerRequest(peer, headers, { args, input } = {}) {
  if (!ALLOWED.has(peer)) return Promise.resolve({ status: 403, body: { error: "not from this address" } });
  if (!same(headers["x-companion-key"] || "", writerKey())) return Promise.resolve({ status: 403, body: { error: "wrong key" } });
  const bad = allowedArgs(args);
  if (bad) return Promise.resolve({ status: 400, body: { error: bad } });
  return new Promise(resolve => {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "rambleon-"));   // no CLAUDE.md or project settings leak in
    const env = { ...process.env };
    delete env.CLAUDECODE; delete env.CLAUDE_CODE_ENTRYPOINT;
    const child = spawn(CLAUDE, args, { cwd, env });
    let stdout = "", stderr = "";
    child.stdout.on("data", d => { stdout += d; });
    child.stderr.on("data", d => { stderr += d; });
    const timer = setTimeout(() => child.kill("SIGTERM"), 600000);
    child.on("close", code => {
      clearTimeout(timer);
      fs.rmSync(cwd, { recursive: true, force: true });
      resolve({ status: 200, body: { code: code ?? 1, stdout, stderr } });
    });
    child.on("error", e => { clearTimeout(timer); resolve({ status: 200, body: { code: 127, stdout: "", stderr: String(e.message) } }); });
    child.stdin.end(String(input || ""));
  });
}
