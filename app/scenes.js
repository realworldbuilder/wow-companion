// Scenes: what a story slide draws when it has no picture of its own. Levels as steps, a day as a line of places, what
// keeps killing you as bars, loot as the game's own icons, a chapter as a page. Each is drawn on a canvas, once for the
// screen (it builds itself up) and once for the shared picture (app/share.js), so the two cannot differ. Sizes are a phone's
// points; the caller scales. `m.data` comes from lib/moments.mjs and is all there is: nothing here invents a number.
// Loaded before share.js and stories.js.
const TOP = new Set(["climb", "route", "foes", "tally"]);               // their words stand above the drawing
const TELLS = new Set(["climb", "route", "foes", "tally", "loot", "spells", "bosses", "party", "quests", "page"]);   // the drawing says what the line under the title would
const GLOW = { level: "245, 196, 81", climb: "245, 196, 81", boss: "255, 122, 60", death: "214, 40, 70", foes: "214, 40, 70", loot: "74, 158, 255", learned: "80, 170, 255", group: "60, 200, 150", quest: "230, 170, 60", route: "60, 180, 200", tally: "190, 90, 220", chapter: "200, 150, 90", next: "143, 92, 255", achievement: "245, 196, 81", dungeon: "110, 130, 160", zone: "80, 190, 110" };
const glowOf = m => GLOW[m.kind] || "143, 92, 255";
const CLASS_HUE = { "death knight": "#e0455c", "demon hunter": "#b95be0", druid: "#ff7c0a", evoker: "#4fb8a4", hunter: "#aad372", mage: "#3fc7eb", monk: "#00ff98", paladin: "#f48cba", priest: "#ffffff", rogue: "#fff468", shaman: "#3d95ff", warlock: "#8788ee", warrior: "#d6a876" };

const sceneToken = (() => { let css; return n => (css ||= getComputedStyle(document.documentElement)).getPropertyValue(n).trim(); })();
const sceneEase = x => 1 - (1 - Math.max(0, Math.min(1, x))) ** 3;
const sceneTime = t => new Date(t * 1000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const sceneDay = iso => new Date(iso + "T12:00:00").toLocaleDateString([], { weekday: "short" });

/** The pictures a scene needs: its icons, and the character where they stand beside it → Map url (or "figure") → image, without the ones that are not there. */
async function sceneArt(m, c) {
  const urls = (m.data?.items || []).map(sceneIcon).filter(Boolean), figure = m.figure && c?.cutout, art = new Map();
  if (figure) urls.push(figure);
  await Promise.all(urls.map(u => new Promise(done => { const i = new Image(); i.onload = () => { art.set(u === figure ? "figure" : u, i); done(); }; i.onerror = done; i.src = u; })));
  return art;
}
const sceneIcon = x => x.itemId ? `/icon/item/${x.itemId}.png` : x.spellId ? `/icon/spell/${x.spellId}.png` : null;

/** Draw m's scene in a box of w by h points. p: how far it has built up, 0 to 1. */
function drawScene(g, m, w, h, p, art = new Map()) {
  const draw = SCENES[m.look], data = m.look === "page" ? { text: m.text } : m.data;
  if (!draw || !data) return;
  g.save(); g.textBaseline = "alphabetic"; g.textAlign = "left"; g.lineCap = "round"; g.lineJoin = "round";
  if (art.has("figure")) figure(g, m.look, art.get("figure"), w, h, sceneEase(p * 1.4));
  draw(sceneBrush(g, art), data, w, h, p);
  g.restore();
}
// the character, on the side the drawing leaves free: under the steps, or to the right of the numbers
function figure(g, look, img, w, h, a) {
  const steps = look === "climb", tall = steps ? h * .56 : h * .98, wide = tall * img.naturalWidth / img.naturalHeight, x = w * (steps ? .74 : .82) + (1 - a) * 30, y = steps ? h - 34 - tall : h * .02;
  g.save(); g.globalAlpha = a * (look === "quests" ? .55 : 1); g.shadowColor = "rgba(0, 0, 0, .55)"; g.shadowBlur = 24; g.translate(x, y); g.scale(-1, 1); g.drawImage(img, -faceX(img) * wide, 0, wide, tall); g.restore();
}
function sceneBrush(g, art) {
  const font = (size, face = "body", weight = 400) => `${weight} ${size}px ${sceneToken(`--${face}`)}`;
  const b = {
    g, art,
    width(s, size, face, weight) { g.font = font(size, face, weight); return g.measureText(s).width; },
    // one line; too long for `max` first shrinks to four fifths, then ends in "…"
    text(s, x, y, { size = 16, face = "body", weight = 400, color = sceneToken("--text"), align = "left", max = 0, alpha = 1 } = {}) {
      s = String(s);
      if (max) {
        const least = size * .8, over = x => b.width(x, size, face, weight) > max;
        while (size > least && over(s)) size -= .5;
        if (over(s)) { const c = [...s], cut = () => `${c.join("").trimEnd()}…`; while (c.length > 1 && over(cut())) c.pop(); s = cut(); }
      }
      g.save(); g.globalAlpha *= alpha; g.font = font(size, face, weight); g.fillStyle = color; g.textAlign = align; g.fillText(s, x, y); g.restore();
      return size;
    },
    box(x, y, bw, bh, r, fill, stroke, line = 1) { g.beginPath(); g.roundRect(x, y, bw, bh, r); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = line; g.stroke(); } },
    icon(x, y, size, item, color) {
      const img = art.get(sceneIcon(item));
      g.save(); g.beginPath(); g.roundRect(x, y, size, size, size * .16); g.clip();
      g.fillStyle = sceneToken("--surface-3"); g.fillRect(x, y, size, size);
      if (img) { const cut = img.naturalWidth * .06; g.drawImage(img, cut, cut, img.naturalWidth - cut * 2, img.naturalHeight - cut * 2, x, y, size, size); }
      g.restore();
      if (!img) b.text([...item.name][0], x + size / 2, y + size * .66, { size: size * .46, face: "display", weight: 700, color, align: "center" });
      b.box(x, y, size, size, size * .16, null, color, 2);
    },
  };
  return b;
}
// n rows in h: how tall each may be, and where the first starts so the block sits in the middle
const rowsIn = (h, n, most) => { const row = Math.min(most, h / n); return { row, top: (h - row * n) / 2 }; };
const moreLine = (b, n, x, y, align) => n > 0 && b.text(`and ${n} more`, x, y, { size: 15, color: sceneToken("--muted"), align });

const SCENES = {
  // steps: a column a day, a block a level
  climb(b, { days }, w, h, p) {
    const lo = days[0].levels[0], hi = days.at(-1).levels.at(-1), n = hi - lo + 1, x0 = 24, wide = (w - 48) / days.length, base = h - 34, tall = Math.min(46, (base - 8) / n);
    const all = days.flatMap((d, i) => d.levels.map(level => ({ level, i }))), gold = sceneToken("--gold");
    days.forEach((d, i) => b.text(sceneDay(d.day), x0 + wide * (i + .5), h - 8, { size: 14, weight: 600, color: i === days.length - 1 ? sceneToken("--text") : sceneToken("--muted"), align: "center" }));
    all.forEach(({ level, i }, at) => {
      const up = sceneEase(p * (all.length + 3) / 3 - at / 3), y = base - (level - lo + 1) * tall, last = level === hi;
      if (up <= 0) return;
      b.g.save(); b.g.globalAlpha = up; b.g.translate(0, -(1 - up) * 26);
      if (last) { b.g.shadowColor = "rgba(245, 196, 81, .8)"; b.g.shadowBlur = 26; }
      b.box(x0 + wide * i + 3, y + 2, wide - 6, tall - 4, Math.min(9, tall / 4), last ? gold : `rgba(245, 196, 81, ${(.12 + .3 * at / all.length).toFixed(3)})`, last ? null : "rgba(245, 196, 81, .35)");
      b.g.shadowBlur = 0;
      b.text(level, x0 + wide * (i + .5), y + tall / 2 + Math.min(20, tall * .6) * .35, { size: Math.min(20, tall * .6), face: "display", weight: 800, color: last ? sceneToken("--on-gold") : sceneToken("--gold-hi"), align: "center" });
      b.g.restore();
    });
  },
  // the day in numbers: as large as they fit
  tally(b, { rows }, w, h, p) {
    const { row, top } = rowsIn(h, rows.length, 108);
    rows.forEach((r, i) => {
      const up = sceneEase(p * 1.6 - i * .15), y = top + row * i, size = Math.min(62, row * .62);
      if (up <= 0) return;
      const used = b.text(Math.round(r.value * up).toLocaleString("en-US"), 24, y + row * .62, { size, face: "display", weight: 800, color: i ? "#fff" : sceneToken("--gold"), alpha: up, max: w - 48 });
      b.text(r.label, 25, y + row * .62 + Math.min(20, used * .42), { size: Math.min(16, row * .19), weight: 600, color: "rgba(244, 241, 250, .75)", alpha: up });
    });
  },
  // the road: places down a line, when they were reached, and what happened there
  route(b, { stops, left }, w, h, p) {
    const { row, top } = rowsIn(h - 10, stops.length, 78), x = 38, y = i => top + row * (i + .5), reach = sceneEase(p) * (stops.length - 1), teal = "#5fd0dc";
    b.g.lineWidth = 3; b.g.strokeStyle = "rgba(255, 255, 255, .14)"; b.g.beginPath(); b.g.moveTo(x, y(0)); b.g.lineTo(x, y(stops.length - 1)); b.g.stroke();
    b.g.strokeStyle = teal; b.g.beginPath(); b.g.moveTo(x, y(0)); b.g.lineTo(x, y(0) + row * reach); b.g.stroke();
    stops.forEach((s, i) => {
      const a = sceneEase((reach - i + .6) * 2), last = i === stops.length - 1, marks = [["boss", "boss", "#ff9a4d"], ["level", "level", sceneToken("--gold")], ["death", "death", "#ff6b81"]].filter(([k]) => s.marks[k]);
      if (a <= 0) return;
      b.g.beginPath(); b.g.arc(x, y(i), last ? 10 : 7, 0, 7); b.g.fillStyle = last ? sceneToken("--gold") : teal; b.g.globalAlpha = a; b.g.fill(); b.g.globalAlpha = 1;
      const time = sceneTime(s.t), tw = b.width(time, 14, "body", 600);
      b.text(s.zone, 64, y(i) + (marks.length ? -1 : 7), { size: Math.min(21, row * .4), face: "display", weight: 700, max: w - 64 - 34 - tw, alpha: a });
      b.text(time, w - 22, y(i) + (marks.length ? -2 : 6), { size: 14, weight: 600, color: sceneToken("--muted"), align: "right", alpha: a });
      let mx = 64;
      for (const [k, word, color] of marks) { const n = s.marks[k], say = `${n} ${word}${n > 1 ? (word === "boss" ? "es" : "s") : ""}`; b.text(say, mx, y(i) + 18, { size: 14, weight: 700, color, alpha: a }); mx += b.width(say, 14, "body", 700) + 14; }
    });
    if (left > 0) b.text(`and ${left} more stops`, 64, h - 2, { size: 13, color: sceneToken("--muted") });
  },
  // who did the killing, most first
  foes(b, { bars, more, total, since }, w, h, p) {
    const { row, top } = rowsIn(h - 30, bars.length, 76), most = bars[0].n, full = w - 48 - 40;
    b.text(`${total} deaths since ${new Date(since + "T12:00:00").toLocaleDateString([], { month: "long", day: "numeric" })}${more ? `, the worst ${bars.length}` : ""}`, 24, top + 16, { size: 15, weight: 600, color: "rgba(244, 241, 250, .75)" });
    bars.forEach((r, i) => {
      const up = sceneEase(p * 1.5 - i * .1), y = top + 30 + row * i, bar = Math.min(20, row * .3), grow = b.g.createLinearGradient(24, 0, 24 + full, 0);
      grow.addColorStop(0, "#7a1230"); grow.addColorStop(1, "#ff4d6d");
      b.text(r.name, 24, y + row * .34, { size: Math.min(18, row * .32), weight: 600, max: w - 48 });
      b.box(24, y + row * .46, Math.max(bar, full * r.n / most * up), bar, bar / 2, grow);
      b.text(r.n, 24 + Math.max(bar, full * r.n / most * up) + 12, y + row * .46 + bar * .84, { size: Math.min(24, bar * 1.25), face: "display", weight: 800, alpha: up });
    });
  },
  // what dropped, in the colour of its quality
  loot(b, { items }, w, h, p) {
    const one = items.length === 1, { row, top } = rowsIn(h, items.length, one ? h : 104);
    items.forEach((x, i) => {
      const up = sceneEase(p * 1.6 - i * .2), color = sceneToken(`--${x.quality}`) || sceneToken("--rare"), size = one ? 132 : Math.min(72, row * .72), y = top + row * i + (row - size) / 2;
      if (up <= 0) return;
      b.g.save(); b.g.globalAlpha = up; b.g.shadowColor = color; b.g.shadowBlur = 24 * up;
      if (one) { b.icon((w - size) / 2, y, size, x, color); }
      else {
        b.icon(24, y, size, x, color); b.g.shadowBlur = 0;
        const [a, c] = twoLines(b, x.name, w - size - 64, 20);
        b.text(a, 40 + size, y + size / 2 + (c ? -4 : 0), { size: 20, face: "display", weight: 700, color, max: w - size - 64 });
        if (c) b.text(c, 40 + size, y + size / 2 + 19, { size: 20, face: "display", weight: 700, color, max: w - size - 64 });
        else b.text(x.quality, 40 + size, y + size / 2 + 20, { size: 14, weight: 600, color: "rgba(244, 241, 250, .7)" });
      }
      b.g.restore();
    });
  },
  // new spells as buttons on a bar
  spells(b, { items, more }, w, h, p) {
    const per = items.length === 1 ? 1 : items.length < 5 ? 2 : 3, lines = Math.ceil(items.length / per), size = per === 1 ? 132 : per === 2 ? 92 : 76, cell = size + 50, top = (h - cell * lines) / 2, wide = (w - 32) / per;
    items.forEach((x, i) => {
      const up = sceneEase(p * 1.8 - i * .14), row = Math.floor(i / per), in_ = Math.min(per, items.length - row * per), cx = w / 2 + (i % per - (in_ - 1) / 2) * wide, y = top + cell * row;
      if (up <= 0) return;
      b.g.save(); b.g.globalAlpha = up; b.g.translate(cx, y + size / 2); b.g.scale(.8 + .2 * up, .8 + .2 * up); b.g.shadowColor = "rgba(245, 196, 81, .5)"; b.g.shadowBlur = 18;
      b.icon(-size / 2, -size / 2, size, x, sceneToken("--gold")); b.g.restore();
      if (per > 1) b.text(x.name.replace(/ \(Rank \d+\)$/, ""), cx, y + size + 22, { size: 14, weight: 600, align: "center", max: wide - 8, alpha: up });
    });
    moreLine(b, more, w / 2, Math.min(h - 2, top + cell * lines + 8), "center");
  },
  // the night's bosses, in the order they fell
  bosses(b, { items, more }, w, h, p) {
    const { row, top } = rowsIn(h - 14, items.length, 74);
    items.forEach((x, i) => {
      const up = sceneEase(p * 1.7 - i * .16), y = top + row * (i + .5);
      if (up <= 0) return;
      b.text(i + 1, 46, y + 11, { size: Math.min(34, row * .56), face: "display", weight: 800, color: "#ff9a4d", align: "right", alpha: up });
      b.text(x.name, 64 + (1 - up) * 24, y + 7, { size: Math.min(21, row * .4), face: "display", weight: 700, max: w - 88, alpha: up });
      if (i) { b.g.fillStyle = "rgba(255, 255, 255, .1)"; b.g.fillRect(24, top + row * i, w - 48, 1); }
    });
    moreLine(b, more, 64, h - 2);
  },
  // who came along: classes, in their colours. No names (the add-on knows them, a story does not tell them)
  party(b, { items }, w, h, p) {
    const n = items.length, r = n === 1 ? 62 : n < 4 ? 46 : 40, per = n < 4 ? n : n === 4 ? 2 : 3, lines = Math.ceil(n / per), cell = r * 2 + 58, top = (h - cell * lines) / 2, wide = (w - 24) / per;
    items.forEach((x, i) => {
      const up = sceneEase(p * 1.8 - i * .16), row = Math.floor(i / per), in_ = Math.min(per, n - row * per), cx = w / 2 + (i % per - (in_ - 1) / 2) * wide, cy = top + cell * row + r, hue = CLASS_HUE[x.cls.toLowerCase()] || "#fff";
      if (up <= 0) return;
      b.g.save(); b.g.globalAlpha = up; b.g.beginPath(); b.g.arc(cx, cy, r * (.7 + .3 * up), 0, 7); b.g.fillStyle = sceneToken("--surface"); b.g.fill(); b.g.globalAlpha = up * .2; b.g.fillStyle = hue; b.g.fill(); b.g.globalAlpha = up; b.g.strokeStyle = hue; b.g.lineWidth = 3; b.g.stroke(); b.g.restore();
      b.text(x.cls[0].toUpperCase(), cx, cy + r * .33, { size: r * .95, face: "display", weight: 800, color: hue, align: "center", alpha: up });
      b.text(x.cls[0].toUpperCase() + x.cls.slice(1).toLowerCase(), cx, cy + r + 24, { size: 16, weight: 700, align: "center", max: wide - 6, alpha: up });
      if (x.level) b.text(`level ${x.level}`, cx, cy + r + 43, { size: 14, color: sceneToken("--muted"), align: "center", alpha: up });
    });
  },
  // the hand-ins, ticked off
  quests(b, { items, more }, w, h, p) {
    const { row, top } = rowsIn(h - 20, items.length, 54);
    items.forEach((name, i) => {
      const up = sceneEase(p * 2 - i * .16), y = top + row * (i + .5), r = Math.min(12, row * .3);
      if (up <= 0) return;
      b.g.save(); b.g.globalAlpha = up; b.g.beginPath(); b.g.arc(24 + r, y, r, 0, 7); b.g.fillStyle = sceneToken("--gold"); b.g.fill();
      b.g.strokeStyle = sceneToken("--on-gold"); b.g.lineWidth = 2.6; b.g.beginPath(); b.g.moveTo(24 + r * .52, y + r * .05); b.g.lineTo(24 + r * .86, y + r * .4); b.g.lineTo(24 + r * 1.5, y - r * .38); b.g.stroke(); b.g.restore();
      b.text(name, 24 + r * 2 + 14, y + 6, { size: Math.min(18, row * .4), weight: 600, max: w - 48 - r * 2 - 14, alpha: up });
    });
    moreLine(b, more, 62, Math.min(h - 2, top + row * items.length + 18));
  },
  // the chapter's opening, as a page of the book
  page(b, { text }, w, h, p) {
    const pad = 28, wide = w - pad * 2;
    let size = 25, lines;
    do { size -= 1; lines = wrapLines(text, wide, 99, s => b.width(s, size, "prose")); } while (size > 15 && lines.length * size * 1.42 > h - 40);
    const step = size * 1.42; lines = wrapLines(text, wide, Math.max(1, Math.floor((h - 30) / step)), s => b.width(s, size, "prose"));
    const top = (h - lines.length * step) / 2;
    b.text("“", pad - 6, top + 6, { size: 74, face: "display", weight: 800, color: "rgba(245, 196, 81, .4)" });
    lines.forEach((s, i) => b.text(s, pad, top + step * (i + .8), { size, face: "prose", color: "#f3e9d6", alpha: sceneEase(p * 2 - i / lines.length) }));
  },
  // how far to the next level
  next(b, { level, have, need }, w, h, p) {
    const r = Math.min(112, h / 2 - 16, w / 2 - 40), x = w / 2, y = h / 2, part = Math.max(0, Math.min(1, have / need)), from = -Math.PI / 2;
    b.g.lineWidth = 15; b.g.strokeStyle = "rgba(255, 255, 255, .12)"; b.g.beginPath(); b.g.arc(x, y, r, 0, 7); b.g.stroke();
    if (part > .005) { b.g.save(); b.g.strokeStyle = sceneToken("--gold"); b.g.shadowColor = "rgba(245, 196, 81, .6)"; b.g.shadowBlur = 18; b.g.beginPath(); b.g.arc(x, y, r, from, from + Math.PI * 2 * part * sceneEase(p)); b.g.stroke(); b.g.restore(); }
    b.text(level, x, y + r * .22, { size: r * .82, face: "display", weight: 800, color: "#fff", align: "center" });
    b.text(`${Math.floor(part * 100)}% to ${level + 1}`, x, y + r * .56, { size: 16, weight: 700, color: sceneToken("--gold"), align: "center" });
  },
};
function twoLines(b, s, max, size) {
  if (b.width(s, size, "display", 700) <= max) return [s];
  const l = wrapLines(s, max, 2, x => b.width(x, size, "display", 700));
  return [l[0], l[1]];
}
