// Pairs the journal's picture stamps with screenshot files. The AddOn records the local time it asked for the
// picture (MMDDYY_HHMMSS); the game names the file a moment later, so a file up to a few seconds after counts.
const FILE = /WoWScrnShot_(\d{6}_\d{6})\.(jpe?g|png|tga)$/i;
const SLACK_SECONDS = 4;

function seconds(stamp) {
  const m = /^(\d\d)(\d\d)(\d\d)_(\d\d)(\d\d)(\d\d)$/.exec(stamp);
  if (!m) return null;
  const [, mo, d, y, h, mi, s] = m.map(Number);
  return Date.UTC(2000 + y, mo - 1, d, h, mi, s) / 1000;
}

export function stampOf(fileName) {
  const m = FILE.exec(fileName);
  return m ? m[1] : null;
}

// stamps: ["110126_222939", …]; files: [name] → { stamp: name }
export function matchShots(stamps, files) {
  const pool = files.map(name => ({ name, at: seconds(stampOf(name) || "") })).filter(f => f.at != null);
  const out = {};
  const taken = new Set();
  for (const stamp of stamps) {
    const at = seconds(stamp);
    if (at == null) continue;
    let best = null;
    for (const f of pool) {
      const d = f.at - at;
      if (d >= 0 && d <= SLACK_SECONDS && !taken.has(f.name) && (!best || d < best.d)) best = { ...f, d };
    }
    if (best) { out[stamp] = best.name; taken.add(best.name); }
  }
  return out;
}

export function journalStamps(journal) {
  return (journal || []).map(e => e.shot).filter(Boolean);
}
