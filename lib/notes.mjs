// Phone notes and the AI chapter. Notes live in data/notes.json and join the journal timeline; chapters in
// data/chapters.json, one per character per day, written by the claude CLI from that day's journal.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFile } from "node:child_process";
import { DATA as DATA_ROOT } from "./paths.mjs";

const DATA = DATA_ROOT;
const NOTES = path.join(DATA, "notes.json");
const CHAPTERS = path.join(DATA, "chapters.json");
const LOCAL_CLAUDE = path.join(os.homedir(), ".local", "bin", "claude");
const CLAUDE = process.env.COMPANION_CLAUDE || (fs.existsSync(LOCAL_CLAUDE) ? LOCAL_CLAUDE : "claude"); // Claude Code, for chapters
fs.mkdirSync(DATA, { recursive: true });

function readJSON(file, fallback) { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return fallback; } }
let notes = readJSON(NOTES, {});
let chapters = readJSON(CHAPTERS, {});

export function notesFor(key) { return notes[key] || []; }
export function addNote(key, text) {
  text = String(text || "").trim().slice(0, 500);
  if (!text) return null;
  const note = { t: Math.floor(Date.now() / 1000), kind: "note", text, source: "phone" };
  (notes[key] ||= []).push(note);
  fs.writeFileSync(NOTES, JSON.stringify(notes, null, 1));
  return note;
}
export function chaptersFor(key) { return chapters[key] || {}; }

function journalText(day) {
  return day.entries.map(e => {
    if (e.kind === "chat") return `${e.time} ${e.speaker || "someone"} (${e.channel}): "${e.title}"`;
    return `${e.time} ${e.title}${e.text ? " — " + e.text : ""}${e.zone ? ` [${e.zone}]` : ""}`;
  }).join("\n");
}

// The newest day in the journal becomes a ~150-word chapter in the character's voice.
export function writeChapter(key, model, { force = false } = {}) {
  const day = model.journal?.[0];
  if (!day) return Promise.resolve({ error: "nothing in the journal yet" });
  const have = chapters[key]?.[day.day];
  if (have && !force) return Promise.resolve({ ...have, cached: true });
  const c = model.character;
  const prompt = `You write the private journal of a World of Warcraft character, in the first person, in their own voice.
Character: ${c.name}, ${c.line}${c.realm ? " of " + c.realm : ""}${c.guild ? ", <" + c.guild + ">" : ""}.
Day: ${day.day}. What happened, from the game's own log (chat lines in quotes are things said aloud in character):
${journalText(day)}

Write one chapter of about 150 words. Grounded in the log only; invent no quests, people or places that are not there.
Warm, a little wry, no headings, no lists, no preamble. Plain text.`;
  return new Promise(resolve => {
    const env = { ...process.env };
    delete env.CLAUDECODE; delete env.CLAUDE_CODE_ENTRYPOINT;
    execFile(CLAUDE, ["-p", "--model", "sonnet", "--output-format", "text", prompt], { timeout: 120000, env, maxBuffer: 1 << 20 },
      (err, stdout, stderr) => {
        if (err) return resolve({ error: `claude: ${String(stderr || err.message).trim().split("\n").pop()}` });
        const text = String(stdout).trim();
        if (!text) return resolve({ error: "claude wrote nothing" });
        const entry = { day: day.day, text, at: Date.now() };
        (chapters[key] ||= {})[day.day] = entry;
        fs.writeFileSync(CHAPTERS, JSON.stringify(chapters, null, 1));
        resolve({ ...entry, cached: false });
      });
  });
}
