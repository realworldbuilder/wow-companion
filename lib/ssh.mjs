// ssh mode (COMPANION_MAC set): reach the Mac that runs the game with short timeouts and a shared control
// connection, so a sleeping laptop costs a few seconds, never a hang.
import { execFile } from "node:child_process";
import os from "node:os";

export const MAC = process.env.COMPANION_MAC || "";
export const RETAIL = process.env.COMPANION_RETAIL || "/Applications/World of Warcraft/_retail_";
export const SCREENSHOTS = `${RETAIL}/Screenshots`;

const OPTS = [
  "-o", "BatchMode=yes", "-o", "ConnectTimeout=5", "-o", "ServerAliveInterval=5", "-o", "ServerAliveCountMax=2",
  "-o", "ControlMaster=auto", "-o", "ControlPersist=10m", "-o", `ControlPath=${os.homedir()}/.ssh/cm-%C`,
];

export function shq(s) { return `'${String(s).replace(/'/g, `'\\''`)}'`; }

// Runs a shell command on the MacBook; resolves the stdout (string, or a Buffer with { binary: true }).
export function ssh(command, { timeout = 12000, binary = false, maxBuffer = 64 * 1024 * 1024 } = {}) {
  return new Promise((resolve, reject) => {
    execFile("ssh", [...OPTS, MAC, command], { timeout, maxBuffer, killSignal: "SIGKILL", encoding: binary ? "buffer" : "utf8" },
      (err, stdout, stderr) => {
        if (err) {
          const e = new Error(`ssh ${MAC}: ${err.killed ? "timed out" : (String(stderr || err.message).trim().split("\n").pop())}`);
          e.code = err.code; e.killed = err.killed;
          reject(e);
        } else resolve(stdout);
      });
  });
}
