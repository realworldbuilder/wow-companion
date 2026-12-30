// A character's story update: the circles across the top of the app. The journal's last two days of play, merged into a
// few slides (one per kind of thing per day), then the newest Rambleon chapter, then what is next. Everything here is
// something the game or the chapter writer saved; nothing is made up to fill a slide.
const MAX = 10;
const RANK = { level: 0, boss: 1, achievement: 2, mount: 2.5, loot: 3, chapter: 4, death: 5, quest: 6, zone: 7, dungeon: 8, photo: 9, group: 10, learned: 11 };
const NEAR = 180;          // a screenshot this many seconds from the event is a picture of it
const FILMED = new Set(["level", "boss", "achievement", "loot", "death", "zone", "dungeon", "mount"]);   // worth a clip
const FINDS = new Set(["rare", "epic", "legendary"]);

const pad = n => String(n).padStart(2, "0");
const isoDay = s => { const d = new Date(s); return Number.isNaN(+d) ? null : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const daysApart = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 86400e3;
const uniq = a => [...new Set(a.filter(Boolean))];
function listed(names, max = 4) {
  const all = uniq(names), more = all.length > max ? all.length - max : 0, shown = more ? all.slice(0, max) : all;
  if (more) return `${shown.join(", ")} and ${more} more`;
  return shown.length > 1 ? `${shown.slice(0, -1).join(", ")} and ${shown.at(-1)}` : shown[0] || "";
}
const strip = (s, word) => String(s || "").replace(word, "").trim();
function clip(s, n) {
  s = String(s || "").trim();
  if (s.length <= n) return s;
  const cut = s.slice(0, n), stop = cut.lastIndexOf(". ");
  return stop > n * .4 ? cut.slice(0, stop + 1) : cut.slice(0, cut.lastIndexOf(" ")) + "…";
}

// one day's events of one kind → [title, text]
const TELL = {
  level: es => [es[0].title, es.length > 1 ? `${es.length} levels in one day, in ${listed(es.map(e => e.zone))}` : `in ${es[0].zone}`],
  boss: es => es.length > 1 ? [`${es.length} bosses down`, listed(es.map(e => strip(e.title, /^Defeated /)).reverse(), 6)] : [es[0].title, `in ${es[0].zone}`],
  loot: es => es.length > 1 ? [`${es.length} rare finds`, listed(es.map(e => strip(e.title, /^Looted /)))] : [es[0].title, `in ${es[0].zone}`],
  death: es => es.length > 1
    ? [`Died ${es.length} times`, [listed(es.map(e => strip(e.text, /^to /))), `in ${listed(es.map(e => e.zone))}`].filter(Boolean).join(", ")]
    : [es[0].title, es[0].text ? es[0].text[0].toUpperCase() + es[0].text.slice(1) : ""],
  group: es => [`Grouped with ${listed(es.map(e => strip(e.title, /^Grouped with /)), 3)}`, `in ${listed(es.map(e => e.zone))}`],
  learned: es => { const n = uniq(es.map(e => strip(e.title, /^Learned /))); return n.length > 1 ? [`Learned ${n.length} spells`, listed(n, 6)] : [`Learned ${n[0]}`, `in ${es[0].zone}`]; },
  achievement: es => es.length > 1 ? [`${es.length} achievements`, listed(es.map(e => e.title))] : [es[0].title, es[0].text],
  mount: es => es.length > 1 ? [`${es.length} new mounts`, listed(es.map(e => strip(e.title, /^New mount: /)))] : [strip(es[0].title, /^New mount: /), `in ${es[0].zone}`],
  zone: es => [`First steps in ${listed(es.map(e => strip(e.title, /^First steps in /)), 3)}`, ""],
  dungeon: es => [es[0].title, ""],
  quest: es => [es[0].title, es[0].text],
};

// what a day can tell: { kind: [entry] }
function byKind(day) {
  const kinds = {};
  for (const e of day.entries || []) {
    if (!TELL[e.kind] || /\|c|\|H/.test(e.title)) continue;            // chat, travel; a raw spell link is a repeat
    if (e.kind === "loot" && !FINDS.has(e.quality)) continue;
    (kinds[e.kind] ||= []).push(e);
  }
  for (const es of Object.values(kinds)) es.sort((a, b) => (b.t || 0) - (a.t || 0));
  return kinds;
}
function daySlides(day, iso) {
  const kinds = byKind(day), pictures = (day.entries || []).filter(e => e.shot), photos = pictures.filter(e => e.kind === "photo");
  const used = new Set();
  const end = Math.max(0, ...(day.entries || []).map(e => e.t || 0)) || null;
  const out = Object.entries(kinds).sort(([a], [b]) => RANK[a] - RANK[b]).map(([kind, es]) => {
    const [title, text] = TELL[kind](es);
    const t = es[0].t || null;
    const pic = photos.find(p => !used.has(p) && es.some(e => e.t && Math.abs(e.t - p.t) <= NEAR && e.zone === p.zone));
    if (pic) used.add(pic);
    const own = es.find(e => e.shot);                                     // the add-on's own picture of the moment
    const by = pictures.length ? pictures.reduce((a, b) => Math.abs(b.t - (t || end)) < Math.abs(a.t - (t || end)) ? b : a) : null;
    return { id: `${kind}:${iso}:${t || es[0].title}`, kind, day: iso, t, order: t || end || 0, title, text: text || "", shot: own?.shot || pic?.shot || null, bg: by?.shot || null, clip: es.find(e => e.clip)?.clip };
  });
  // the day's last two pictures that no event claimed
  for (const p of photos.filter(p => !used.has(p)).sort((a, b) => b.t - a.t).slice(0, 2)) {
    out.push({ id: `photo:${iso}:${p.t}`, kind: "photo", day: iso, t: p.t, order: p.t, title: p.zone || "A picture", text: "", shot: p.shot, bg: p.shot });
  }
  return out;
}

// the days a story covers: the last day of play and the one before it, newest first
function recent(model) {
  const days = (model?.journal || []).map(d => ({ d, iso: isoDay(d.day) })).filter(x => x.iso).sort((a, b) => b.iso.localeCompare(a.iso));
  return days.filter(x => daysApart(x.iso, days[0].iso) <= 1).slice(0, 2);
}
/** The moments a recording could show, one list a slide, newest first (lib/clips.mjs). */
export function clipCandidates(model) {
  return recent(model).flatMap(x => Object.entries(byKind(x.d))).filter(([kind]) => FILMED.has(kind)).map(([, es]) => es.filter(e => e.t)).filter(es => es.length);
}

/** → { headline, day, t, slides } or null when there is nothing to tell. Slides run oldest to newest. */
export function momentsFor(model, stories = []) {
  const days = recent(model);
  let slides = days.flatMap(x => daySlides(x.d, x.iso));
  // over the limit, the least interesting go first, the older day's before the newer's
  slides = slides.sort((a, b) => RANK[a.kind] - RANK[b.kind] || b.order - a.order).slice(0, MAX).sort((a, b) => a.day.localeCompare(b.day) || a.order - b.order);

  const s = stories[0], newest = days[0]?.iso;
  if (s && (!newest || s.date >= newest || daysApart(s.date, newest) <= 2)) {
    const m = /^Chapter\s+(\d+)\s*[—–-]\s*(.+)$/.exec(s.title || "");
    const after = slides.findIndex(x => x.day > s.date);      // it closes its own day
    slides.splice(after < 0 ? slides.length : after, 0, { id: `chapter:${s.date}:${s.title}`, kind: "chapter", no: m ? Number(m[1]) : null, day: s.date, t: null, title: m ? m[2] : s.title, text: clip((s.text || "").split(/\n\s*\n/)[0], 300), shot: null, bg: null });
  }
  if (!slides.length) return null;

  // the row's one line: the best thing from the newest day there is news from
  const last = slides.reduce((a, b) => b.day > a ? b.day : a, "");
  const top = slides.filter(x => x.day === last).sort((a, b) => RANK[a.kind] - RANK[b.kind])[0];

  const f = model?.forever;
  if (f?.plan?.title) {
    const where = [f.subzone, f.zone].filter(Boolean).join(", "), left = f.xpMax ? f.xpMax - (f.xp || 0) : 0;
    slides.push({ id: `next:${f.plan.title}`, kind: "next", day: null, t: null, title: f.plan.title, shot: null, bg: null,
      text: [where && `Logged out in ${where}.`, left && `${left.toLocaleString("en-US")} xp to level ${(model.character?.level || 0) + 1}.`].filter(Boolean).join(" ") });
  }
  return { headline: top.title, day: top.day, t: top.t, slides: slides.map(({ order, ...x }) => x) };
}
