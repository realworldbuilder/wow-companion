#!/usr/bin/env node
// wow-companion: one command for everything outside the game.
//   wow-companion                 start the phone app (same as `serve`)
//   wow-companion export [opts]   print your character as JSON for any AI (or a script)
//   wow-companion connect         a code that connects your phone, at home or away
//   wow-companion mcp             an MCP server on stdio: Claude, Codex, Cursor, Gemini ask about your character
//   wow-companion install-addon   copy the addon into your WoW AddOns folder
//   wow-companion where           which WoW folder and file it reads
// Node 20+, no dependencies.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { source, findLocalWow } from "./lib/source.mjs";
import { readCharacters, pick, listing, agentView, SECTIONS } from "./lib/agent.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const VERSION = JSON.parse(fs.readFileSync(path.join(here, "package.json"), "utf8")).version;
const [cmd = "serve", ...rest] = process.argv.slice(2);

function opt(name) {
  const i = rest.indexOf(`--${name}`);
  if (i < 0) return undefined;
  const v = rest[i + 1];
  return v && !v.startsWith("--") ? v : true;
}

const HELP = `WoW Companion ${VERSION}

  wow-companion                       the phone app on http://localhost:4210 (and your Wi-Fi)
  wow-companion export                every section of your newest character, as JSON
      --character <name>              another character (name or Name-Realm)
      --only character,gear,talents   just these: ${SECTIONS.join(", ")}
      --days <n>                      journal days to include (3)
      --list                          the characters in the file
      --file <Companion.lua>          read this file instead of looking for it
  wow-companion connect               a code that connects your phone, at home or away
      --shots                         send your screenshots too (they can show other players' names and chat)
      --chapters                      send your journal chapters too (they can quote other players)
  wow-companion disconnect            delete everything stored online
  wow-companion mcp                   MCP server on stdio (tools: list_characters, get_character)
  wow-companion install-addon         copy the addon into Interface/AddOns
  wow-companion where                 the WoW folder and file it reads

  COMPANION_WOW=<path to _retail_> when WoW is not in the usual place.
`;

async function exportCmd() {
  const { characters } = await readCharacters({ file: typeof opt("file") === "string" ? opt("file") : undefined });
  if (opt("list")) return console.log(JSON.stringify(listing(characters), null, 2));
  const c = pick(characters, typeof opt("character") === "string" ? opt("character") : undefined);
  if (!c) throw new Error(`no such character. Try: wow-companion export --list`);
  const only = typeof opt("only") === "string" ? opt("only").split(",").map(s => s.trim()).filter(s => SECTIONS.includes(s)) : SECTIONS;
  const days = Number(opt("days")) || 3;
  console.log(JSON.stringify(agentView(c.model, only, { days }), null, opt("pretty") ? 2 : 0));
}

function installAddon() {
  const wow = findLocalWow();
  if (!wow) throw new Error("World of Warcraft not found. Set COMPANION_WOW to your _retail_ folder and try again.");
  const to = path.join(wow, "Interface", "AddOns", "Companion");
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.rmSync(to, { recursive: true, force: true });
  fs.cpSync(path.join(here, "addon", "Companion"), to, { recursive: true });
  console.log(`Installed the addon to ${to}\nRestart WoW (or log out to the character screen and back in), then type /companion.`);
}

// --- the hosted app (cloud/): a code for the phone ----------------------------------------------------------------
async function connect() {
  const cloud = await import("./lib/cloud.mjs");
  const old = cloud.settings(), hub = (process.env.COMPANION_HUB || old?.hub || "").replace(/\/$/, "");
  if (!hub) throw new Error("The hosted app is not open yet. On your own network, run wow-companion and open the address it prints.");
  const base = `http://127.0.0.1:${process.env.PORT || 4210}`;
  const up = () => fetch(`${base}/api/characters`).then(r => r.ok && r.json()).catch(() => null);
  const mine = !(await up());
  if (mine) await import("./server.mjs");
  let list = null;
  for (let i = 0; i < 60 && !(list = await up())?.characters?.length; i++) await new Promise(r => setTimeout(r, 500));
  if (!list?.characters?.length) throw new Error("No character yet. In game, type /companion save, then try again.");
  let s = old?.token && old.hub === hub ? old : { hub, token: (await cloud.call(hub, "POST", "new")).token };
  s = { ...s, shots: !!opt("shots"), chapters: !!opt("chapters") };
  cloud.saveSettings(s);
  console.log(`Sending ${list.characters.length} character(s)…`);
  await cloud.publish(base, s, { force: true });
  const { code, minutes } = await cloud.call(hub, "POST", "pair", { token: s.token });
  console.log(`\n  On your phone, open ${hub}\n  and type this code:   ${code}\n\n  It works once, for ${minutes} minutes.${mine ? " Leave this window open while you play." : ""}`);
}
async function disconnect() {
  const cloud = await import("./lib/cloud.mjs"), s = cloud.settings();
  if (!s) return console.log("Not connected.");
  await cloud.call(s.hub, "DELETE", "account", { token: s.token }).catch(e => { if (e.status !== 401) throw e; });
  cloud.forget();
  console.log("Deleted everything stored online. Your phone is disconnected.");
}

// --- MCP (2025-06-18 and earlier), newline-delimited JSON-RPC on stdio ------------------------------------------
const TOOLS = [
  {
    name: "list_characters",
    description: "List the World of Warcraft characters the Companion addon has saved: name, realm, level, race, spec, item level and when the snapshot was taken.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "get_character",
    description: "Read a World of Warcraft character as the game last saved it (the player types /companion save to refresh). " +
      "Sections: character (level, race, class, spec, ilvl, guild), stats, gear (every slot with item level and Wowhead link), " +
      "talents (active loadout with import string, every talent taken with its text, saved loadouts), keybinds (every key on every bar and modifier, " +
      "with what is bound there, plus each ability's tooltip), guide (the spec's opener and priority list with the player's own keys, talents still to learn), " +
      "journal (recent days: levels, zones, bosses, deaths, quests, notes and in-character chat). Ask only for the sections you need.",
    inputSchema: {
      type: "object",
      properties: {
        character: { type: "string", description: "Name or Name-Realm. Omit for the most recently played." },
        sections: { type: "array", items: { type: "string", enum: SECTIONS }, description: "Omit for all." },
        days: { type: "integer", minimum: 1, maximum: 30, description: "Journal days (default 3)." },
      },
      additionalProperties: false,
    },
  },
];

async function callTool(name, args = {}) {
  const { characters } = await readCharacters();
  if (name === "list_characters") return listing(characters);
  if (name === "get_character") {
    const c = pick(characters, args.character);
    if (!c) throw new Error(`No character "${args.character}". Known: ${characters.map(x => x.key).join(", ")}`);
    const sections = Array.isArray(args.sections) && args.sections.length ? args.sections.filter(s => SECTIONS.includes(s)) : SECTIONS;
    return { key: c.key, ...agentView(c.model, sections, { days: args.days || 3 }) };
  }
  throw new Error(`unknown tool ${name}`);
}

function mcp() {
  const send = msg => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...msg }) + "\n");
  let buf = "";
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", chunk => {
    buf += chunk;
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (line) handle(line);
    }
  });
  async function handle(line) {
    let msg;
    try { msg = JSON.parse(line); } catch { return send({ id: null, error: { code: -32700, message: "parse error" } }); }
    const { id, method, params } = msg;
    if (id === undefined) return; // notifications
    try {
      if (method === "initialize") {
        return send({ id, result: {
          protocolVersion: params?.protocolVersion || "2025-06-18",
          capabilities: { tools: {} },
          serverInfo: { name: "wow-companion", version: VERSION },
          instructions: "Live read of the player's World of Warcraft character (gear, stats, talents, keybinds, spec guide, journal) from the Companion addon. If data looks stale, ask the player to type /companion save in game.",
        } });
      }
      if (method === "ping") return send({ id, result: {} });
      if (method === "tools/list") return send({ id, result: { tools: TOOLS } });
      if (method === "tools/call") {
        try {
          const out = await callTool(params?.name, params?.arguments);
          return send({ id, result: { content: [{ type: "text", text: JSON.stringify(out) }] } });
        } catch (e) {
          return send({ id, result: { content: [{ type: "text", text: e.message }], isError: true } });
        }
      }
      send({ id, error: { code: -32601, message: `no method ${method}` } });
    } catch (e) { send({ id, error: { code: -32603, message: e.message } }); }
  }
}

try {
  if (cmd === "serve") await import("./server.mjs");
  else if (cmd === "export") await exportCmd();
  else if (cmd === "connect") await connect();
  else if (cmd === "disconnect") await disconnect();
  else if (cmd === "mcp") mcp();
  else if (cmd === "install-addon") installAddon();
  else if (cmd === "where") {
    const f = await source.find().catch(e => ({ error: e.message }));
    console.log(`reads: ${source.where} (${source.mode})\nfile:  ${f?.file || f?.error || "no Companion.lua yet"}`);
  } else if (cmd === "help" || cmd === "--help" || cmd === "-h") console.log(HELP);
  else if (cmd === "--version" || cmd === "-v") console.log(VERSION);
  else { console.error(HELP); process.exit(2); }
} catch (e) { console.error(`wow-companion: ${e.message}`); process.exit(1); }
