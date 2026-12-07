// Where the game's files are. Two ways, one interface:
//   local (the default): WoW is on this computer. The folder is found by itself on macOS and Windows, or set with
//     COMPANION_WOW (the `_retail_` folder). Every account under WTF/Account is searched; the newest file wins.
//   ssh: WoW is on another Mac you can `ssh` into with a key (COMPANION_MAC=<host>, COMPANION_RETAIL=<_retail_ path>).
//     The app server runs on an always-on machine and the game on a laptop.
// Both give: find() → { mtime, file } | null, readText(file), listShots() → [name], readShot(name) → Buffer.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { ssh, shq, MAC, RETAIL } from "./ssh.mjs";

const NAMES = ["Companion.lua", "RPSpec.lua"]; // RPSpec.lua: the addon's earlier name, same schema

function localCandidates() {
  const flavor = process.env.COMPANION_FLAVOR || "_retail_";
  const roots = process.platform === "win32"
    ? ["C:\\Program Files (x86)\\World of Warcraft", "C:\\Program Files\\World of Warcraft", "D:\\World of Warcraft",
       "D:\\Games\\World of Warcraft", "E:\\World of Warcraft", "C:\\Games\\World of Warcraft"]
    : ["/Applications/World of Warcraft", path.join(os.homedir(), "Applications", "World of Warcraft"),
       path.join(os.homedir(), "Games", "World of Warcraft")];
  return roots.map(r => path.join(r, flavor));
}

export function findLocalWow() {
  if (process.env.COMPANION_WOW) return process.env.COMPANION_WOW;
  return localCandidates().find(p => fs.existsSync(path.join(p, "WTF"))) || null;
}

const SHOT = /^WoWScrnShot_\d{6}_\d{6}\.(jpe?g|png)$/i;

function localSource() {
  const wow = findLocalWow();
  const where = wow || "(World of Warcraft not found: set COMPANION_WOW to your _retail_ folder)";
  return {
    mode: "local", where,
    async find() {
      if (!wow) throw new Error(`World of Warcraft not found. Set COMPANION_WOW to the _retail_ folder.`);
      const acct = path.join(wow, "WTF", "Account");
      let best = null;
      for (const name of NAMES) {
        for (const a of fs.existsSync(acct) ? fs.readdirSync(acct) : []) {
          const f = path.join(acct, a, "SavedVariables", name);
          let st; try { st = fs.statSync(f); } catch { continue; }
          const mtime = Math.floor(st.mtimeMs / 1000);
          if (!best || mtime > best.mtime) best = { mtime, file: f };
        }
        if (best) return best; // Companion.lua beats RPSpec.lua whatever the dates
      }
      return null;
    },
    async readText(file) { return fs.readFileSync(file, "utf8"); },
    async listShots() {
      try { return fs.readdirSync(path.join(wow, "Screenshots")).filter(f => SHOT.test(f)).sort(); } catch { return []; }
    },
    async readShot(name) { return fs.readFileSync(path.join(wow, "Screenshots", name)); },
  };
}

function sshSource() {
  return {
    mode: "ssh", where: `${MAC}:${RETAIL}`,
    async find() {
      // Companion.lua beats RPSpec.lua whatever the dates; the newest account's file wins.
      for (const n of NAMES) {
        const out = (await ssh(`for p in ${shq(RETAIL)}/WTF/Account/*/SavedVariables/${n}; do [ -f "$p" ] && stat -f '%m %N' "$p"; done | sort -rn | head -1; true`)).trim();
        const m = /^(\d+) (.+)$/.exec(out);
        if (m) return { mtime: Number(m[1]), file: m[2] };
      }
      return null;
    },
    readText: file => ssh(`cat ${shq(file)}`, { timeout: 20000 }),
    async listShots() {
      const listing = await ssh(`ls -1 ${shq(RETAIL + "/Screenshots")} 2>/dev/null; true`);
      return listing.split("\n").map(s => s.trim()).filter(f => SHOT.test(f));
    },
    readShot: name => ssh(`cat ${shq(RETAIL + "/Screenshots/" + name)}`, { binary: true, timeout: 30000 }),
  };
}

export const source = process.env.COMPANION_MAC ? sshSource() : localSource();
