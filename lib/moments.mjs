// A character's story update: the circles across the top of the app. The journal's last two days of play, merged into a
// few slides (one per kind of thing per day), then the newest Rambleon chapter, then what is next. Everything here is
// something the game or the chapter writer saved; nothing is made up to fill a slide.
const MAX = 10;
const RANK = { level: 0, boss: 1, achievement: 2, loot: 3, chapter: 4, death: 5, quest: 6, climb: 3.5, tally: 4.5, route: 6.5, foes: 8.5, zone: 7, dungeon: 8, photo: 9, group: 10, learned: 11 };
const NEAR = 180;          // a screenshot this many seconds from the event is a picture of it
const FILMED = new Set(["level", "boss", "achievement", "loot", "death", "zone", "dungeon"]);   // worth a clip
const FINDS = new Set(["rare", "epic", "legendary"]);
const CLASSES = /\b(Death Knight|Demon Hunter|Druid|Evoker|Hunter|Mage|Monk|Paladin|Priest|Rogue|Shaman|Warlock|Warrior)\b/i;

const SUMS = new Set(["climb", "tally", "route", "foes"]);   // sum up the others: never the headline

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
  const kinds = byKind(day), photos = (day.entries || []).filter(e => e.kind === "photo" && e.shot);
  const used = new Set();
  const end = Math.max(0, ...(day.entries || []).map(e => e.t || 0)) || null;
  const out = Object.entries(kinds).sort(([a], [b]) => RANK[a] - RANK[b]).map(([kind, es]) => {
    const [title, text] = TELL[kind](es);
    const t = es[0].t || null;
    const pic = photos.find(p => !used.has(p) && es.some(e => e.t && Math.abs(e.t - p.t) <= NEAR && e.zone === p.zone));
    if (pic) used.add(pic);
    const by = photos.length ? photos.reduce((a, b) => Math.abs(b.t - (t || end)) < Math.abs(a.t - (t || end)) ? b : a) : null;
    return { id: `${kind}:${iso}:${t || es[0].title}`, kind, day: iso, t, order: t || end || 0, title, text: text || "", shot: pic?.shot || null, bg: by?.shot || null, clip: es.find(e => e.clip)?.clip, ...sceneOf(kind, es) };
  });
  // the day's last two pictures (or clips of an arrival) that no event claimed
  for (const p of (day.entries || []).filter(e => e.kind === "photo" && (e.shot || e.clip) && !used.has(e)).sort((a, b) => b.t - a.t).slice(0, 2)) {
    out.push({ id: `photo:${iso}:${p.t}`, kind: "photo", day: iso, t: p.t, order: p.t, title: p.zone || "A picture", text: "", shot: p.shot || null, bg: p.shot || null, clip: p.clip });
  }
  const way = routeOf(day);
  if (way) out.push({ id: `route:${iso}`, kind: "route", day: iso, t: null, order: end + 2, shot: null, bg: null, ...way });
  return out;
}

// --- scenes: a slide that draws what it knows (app/scenes.js) instead of standing the character in front of it again.
// Every number and name in one comes from the journal or the add-on's save. `data` says what to draw.
const nameOf = e => strip(e.title, /^(Defeated|Looted|Learned) /);
const each = (es, name) => { const had = new Set(); return es.filter(e => { const n = name(e); return n && !had.has(n) && had.add(n); }); };
function sceneOf(kind, es) {
  if (kind === "loot") return { look: "loot", data: { items: each(es, nameOf).slice(0, 4).map(e => ({ name: nameOf(e), quality: e.quality, itemId: e.itemId })) } };
  if (kind === "learned") return { look: "spells", data: { items: each(es, nameOf).slice(0, 6).map(e => ({ name: nameOf(e), spellId: e.spellId })), more: Math.max(0, each(es, nameOf).length - 6) } };
  if (kind === "boss" && es.length > 1) return { look: "bosses", data: { items: es.slice(0, 6).reverse().map(e => ({ name: nameOf(e), t: e.t })), more: Math.max(0, es.length - 6) } };
  if (kind === "group") {
    // classes and levels, never names; on a phone away from home only the class is left (lib/cloud.mjs)
    const items = each(es, e => e.title).map(e => ({ cls: (CLASSES.exec(e.text) || CLASSES.exec(e.title))?.[1], level: Number(/level (\d+)/.exec(e.text)?.[1]) || null })).filter(x => x.cls);
    return items.length ? { look: "party", data: { items: items.slice(0, 5) } } : {};
  }
  if (kind === "quest" && es[0].names?.length) return { look: "quests", data: { items: es[0].names, more: Math.max(0, (es[0].count || 0) - es[0].names.length) } };
  return {};
}
/** Where a day went: the zones in the order they were seen, with what happened there. */
function routeOf(day) {
  const stops = [];
  for (const e of (day.entries || []).filter(e => e.t && e.zone).sort((a, b) => a.t - b.t)) {
    if (stops.at(-1)?.zone !== e.zone) stops.push({ zone: e.zone, t: e.t, end: e.t, marks: {} });
    const s = stops.at(-1); s.end = e.t;
    if (["boss", "death", "level"].includes(e.kind)) s.marks[e.kind] = (s.marks[e.kind] || 0) + 1;
  }
  const zones = uniq(stops.map(s => s.zone));
  if (zones.length < 3) return null;
  // seven fit: the ends stay, then where something happened, then the longest stays
  const worth = (s, i) => i === 0 || i === stops.length - 1 ? 1e12 : Object.keys(s.marks).length * 1e9 + s.end - s.t;
  const keep = new Set(stops.map((s, i) => [worth(s, i), i]).sort((a, b) => b[0] - a[0]).slice(0, 7).map(x => x[1]));
  return { title: `${zones.length} zones in a day`, text: `From ${stops[0].zone} to ${stops.at(-1).zone}`, look: "route",
    data: { stops: stops.filter((_, i) => keep.has(i)).map(({ zone, t, marks }) => ({ zone, t, marks })), left: stops.length - keep.size } };
}
/** Levels by the day they came, as steps: at least four of them over two days. */
function climbOf(model) {
  const days = (model?.journal || []).map(d => ({ day: isoDay(d.day), levels: uniq((d.entries || []).filter(e => e.kind === "level").map(e => e.level || Number(/\d+/.exec(e.title)?.[0]))).sort((a, b) => a - b) }))
    .filter(d => d.day && d.levels.length).sort((a, b) => a.day.localeCompare(b.day)).slice(-5);
  while (days.length > 1 && days.at(-1).levels.at(-1) - days[0].levels[0] > 14) days.shift();
  const n = days.reduce((s, d) => s + d.levels.length, 0);
  return days.length > 1 && n >= 4 ? { n, days } : null;
}
/** What does the killing: every death in the journal by who did it, or by zone where the game does not say. */
function foesOf(model) {
  const es = (model?.journal || []).flatMap(d => (d.entries || []).filter(e => e.kind === "death").map(e => ({ ...e, day: isoDay(d.day) })));
  if (es.length < 3) return null;
  const named = es.filter(e => /^to /.test(e.text || "")).length > es.length / 2, count = {};
  for (const e of es) { const k = named ? strip(e.text, /^to /) || "Something else" : e.zone || "Somewhere"; count[k] = (count[k] || 0) + 1; }
  const bars = Object.entries(count).map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n);
  return { total: es.length, by: named ? "killer" : "zone", since: es.map(e => e.day).sort()[0], bars: bars.slice(0, 6), more: Math.max(0, bars.length - 6) };
}
function tallyOf(model, day, iso) {
  const d = model?.forever?.day;
  if (!d || d.day !== iso) return null;
  const n = kind => (day.entries || []).filter(e => e.kind === kind).length, h = Math.floor((d.seconds || 0) / 3600), min = Math.round((d.seconds || 0) % 3600 / 60);
  const rows = [["xp earned", d.xp], ["enemies killed", d.kills], ["quests turned in", d.turnedIn], ["levels", d.levels?.length], ["bosses down", n("boss")], ["zones", uniq((day.entries || []).map(e => e.zone)).length], ["deaths", d.deaths]].filter(r => r[1]).slice(0, 5).map(([label, value]) => ({ label, value }));
  return rows.length > 2 && d.seconds >= 600 ? { title: `${[h && `${h} h`, min && `${min} min`].filter(Boolean).join(" ")} in Azeroth`, text: rows.map(r => `${r.value.toLocaleString("en-US")} ${r.label}`).join(", "), look: "tally", data: { rows } } : null;
}
/** One picture, one slide: whatever has none of its own draws a scene, and the character stands differently each time. */
function dress(slides, model) {
  const climb = climbOf(model), foes = foesOf(model), out = [];
  const lastOf = kind => slides.filter(s => s.kind === kind).at(-1);
  const level = lastOf("level"), death = lastOf("death");
  for (const s of slides) {
    out.push(s);
    const film = s.clip || s.shot;
    if (s === level && climb) {
      const scene = { look: "climb", data: { days: climb.days } };
      if (film) out.push({ id: `climb:${s.id}`, kind: "climb", day: s.day, t: null, order: s.order + .5, title: `${climb.n} levels in ${climb.days.length} days`, text: `Level ${climb.days[0].levels[0]} to ${climb.days.at(-1).levels.at(-1)}`, shot: null, bg: null, ...scene });
      else Object.assign(s, scene);
    }
    if (s === death && foes) {
      const scene = { look: "foes", data: foes };
      if (film) out.push({ id: `foes:${s.id}`, kind: "foes", day: s.day, t: null, order: s.order + .5, title: foes.by === "killer" ? "What keeps killing you" : "Where you keep dying", text: `${foes.total} deaths`, shot: null, bg: null, ...scene });
      else Object.assign(s, scene);
    }
  }
  return out;
}
/** A list, a road or a group is told once a story: the fuller one, unless that would leave the newest day with nothing. */
function once(slides, newest) {
  const size = s => (s.data.items || s.data.stops).length + (s.data.more || s.data.left || 0);
  for (const look of ["route", "party", "quests"]) {
    const same = slides.filter(s => s.look === look && !s.clip && !s.shot).sort((a, b) => size(b) - size(a) || b.day.localeCompare(a.day));
    const lone = slides.filter(s => s.day === newest && !SUMS.has(s.kind)).length === 1 && same.find(s => s.day === newest);
    const keep = lone || same[0];
    slides = slides.filter(s => s === keep || !same.includes(s));
  }
  return slides;
}
function pictures(slides) {
  const used = new Set(slides.flatMap(s => s.clip ? [] : s.shot ? [s.shot] : []));
  let pose = 0;
  for (const s of slides) {
    if (s.clip || s.shot) { if (s.look !== "loot") { s.look = "film"; delete s.data; } s.bg = null; continue; }
    if (s.look === "party" && s.data.items.length > 1) { s.text = s.title; s.title = "In good company"; }
    if (!s.look) { s.look = "art"; s.pose = pose++ % 3; }
    if (s.look !== "art" || !s.bg || used.has(s.bg)) s.bg = null; else used.add(s.bg);
  }
  // and beside one of the drawings, where there is room: the graph first, a short list only without one
  const free = slides.find(s => s.look === "climb") || slides.find(s => s.look === "tally") || slides.find(s => s.look === "quests" && s.data.items.length < 5);
  if (free) free.figure = true;
  return slides;
}

// the days a story covers: the last day of play and the one before it, newest first
function recent(model) {
  const days = (model?.journal || []).map(d => ({ d, iso: isoDay(d.day) })).filter(x => x.iso).sort((a, b) => b.iso.localeCompare(a.iso));
  return days.filter(x => daysApart(x.iso, days[0].iso) <= 1).slice(0, 2);
}
/** The moments a recording could show, one list a slide, newest first (lib/clips.mjs). An arrival somewhere is one too. */
export function clipCandidates(model) {
  const days = recent(model), arrivals = days.flatMap(x => (x.d.entries || []).filter(e => e.kind === "photo" && e.t).sort((a, b) => b.t - a.t).slice(0, 2)).map(e => [e]);
  return [...days.flatMap(x => Object.entries(byKind(x.d))).filter(([kind]) => FILMED.has(kind)).map(([, es]) => es.filter(e => e.t)).filter(es => es.length), ...arrivals];
}

/** → { headline, day, t, slides } or null when there is nothing to tell. Slides run oldest to newest. */
export function momentsFor(model, stories = []) {
  const days = recent(model);
  let slides = dress(days.flatMap(x => daySlides(x.d, x.iso)).sort((a, b) => a.day.localeCompare(b.day) || a.order - b.order), model);
  slides = once(slides, days[0]?.iso);
  const tally = days[0] && tallyOf(model, days[0].d, days[0].iso);
  if (tally) slides.push({ id: `tally:${days[0].iso}`, kind: "tally", day: days[0].iso, t: null, order: Infinity, shot: null, bg: null, ...tally });
  // over the limit, the least interesting go first, the older day's before the newer's
  slides = slides.sort((a, b) => RANK[a.kind] - RANK[b.kind] || b.order - a.order).slice(0, MAX).sort((a, b) => a.day.localeCompare(b.day) || a.order - b.order);

  const s = stories[0], newest = days[0]?.iso;
  if (s && (!newest || s.date >= newest || daysApart(s.date, newest) <= 2)) {
    const m = /^Chapter\s+(\d+)\s*[—–-]\s*(.+)$/.exec(s.title || "");
    const after = slides.findIndex(x => x.day > s.date);      // it closes its own day
    slides.splice(after < 0 ? slides.length : after, 0, { id: `chapter:${s.date}:${s.title}`, kind: "chapter", no: m ? Number(m[1]) : null, day: s.date, t: null, title: m ? m[2] : s.title, text: clip((s.text || "").split(/\n\s*\n/)[0], 300), shot: null, bg: null, look: "page" });
  }
  if (!slides.length) return null;

  // the row's one line: the best thing from the newest day there is news from
  const last = slides.reduce((a, b) => b.day > a ? b.day : a, "");
  const news = slides.filter(x => x.day === last), top = (news.some(x => !SUMS.has(x.kind)) ? news.filter(x => !SUMS.has(x.kind)) : news).sort((a, b) => RANK[a.kind] - RANK[b.kind])[0];

  const f = model?.forever;
  if (f?.plan?.title) {
    const where = [f.subzone, f.zone].filter(Boolean).join(", "), left = f.xpMax ? f.xpMax - (f.xp || 0) : 0;
    slides.push({ id: `next:${f.plan.title}`, kind: "next", day: null, t: null, title: f.plan.title, shot: null, bg: null, look: f.xpMax && model.character?.level ? "next" : undefined,
      data: f.xpMax && model.character?.level ? { level: model.character.level, have: f.xp || 0, need: f.xpMax } : undefined,
      text: [where && `Logged out in ${where}.`, left && `${left.toLocaleString("en-US")} xp to level ${(model.character?.level || 0) + 1}.`].filter(Boolean).join(" ") });
  }
  return { headline: top.title, day: top.day, t: top.t, slides: pictures(slides).map(({ order, ...x }) => x) };
}
