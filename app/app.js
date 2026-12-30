// Companion: the phone's view of one character. Vanilla JS, hash-routed tabs, polls the server every 30 s.
const $ = (sel, el = document) => el.querySelector(sel);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const PATH_ON = !!(window.COMPANION && window.COMPANION.path); // the Forever Path tab: only where the server has it
const TABS = PATH_ON ? ["path", "character", "build", "keys", "guide", "journal"] : ["character", "build", "keys", "guide", "journal"];
const HOME = TABS[0];
if (!PATH_ON) document.querySelector('#tabs a[data-tab="path"]')?.remove();
const GLYPH = { level: "▲", zone: "◆", achievement: "★", boss: "⚔", death: "☠", mount: "♞", note: "✎", mark: "✎", photo: "◉", spec: "✦", quest: "✓", chat: "❝", dungeon: "⛫", flightpath: "➶", flight: "➶", hearth: "⌂", learned: "✦", loot: "◈", group: "☍" };
const STAT_ORDER = [["health", "Health"], ["agility", "Agility"], ["intellect", "Intellect"], ["strength", "Strength"], ["stamina", "Stamina"], ["armor", "Armor"], ["crit", "Crit %"], ["haste", "Haste %"], ["mastery", "Mastery %"], ["versatility", "Vers %"]];
const LEFT = ["head", "neck", "shoulder", "back", "chest", "shirt", "tabard", "wrist"];
const RIGHT = ["hands", "waist", "legs", "feet", "finger1", "finger2", "trinket1", "trinket2"];
const SLOT_NAMES = { ranged: "Ranged", head: "Head", neck: "Neck", shoulder: "Shoulder", back: "Back", chest: "Chest", shirt: "Shirt", tabard: "Tabard", wrist: "Wrist", hands: "Hands", waist: "Waist", legs: "Legs", feet: "Feet", finger1: "Ring", finger2: "Ring", trinket1: "Trinket", trinket2: "Trinket", mainHand: "Main hand", offHand: "Off hand" };

// The main (the server marks him: Rambleon on Forever) opens on every visit; tapping the name in the header shows
// someone else until the app is closed. The old per-device memory of the last character is dropped on purpose.
localStorage.removeItem("companion.key");
// Inside the iPhone app (?app=1) the native tab bar is the only bar, and the app says which character (?c=).
const QS = new URLSearchParams(location.search);
if (QS.get("app")) document.documentElement.classList.add("in-app");
const state = { list: [], key: QS.get("c") || sessionStorage.getItem("companion.key") || null, data: null, layer: null, tab: null, sync: null, busy: false };

function tab() { const t = location.hash.replace("#", "").split("/")[0]; return TABS.includes(t) ? t : HOME; }
function toast(msg) { const t = document.createElement("div"); t.className = "toast"; t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), 1600); }
function ago(ms) { if (!ms) return "never"; const s = Math.max(0, (Date.now() - ms) / 1000); if (s < 60) return "just now"; if (s < 3600) return `${Math.floor(s / 60)} min ago`; if (s < 86400) return `${Math.floor(s / 3600)} h ago`; return `${Math.floor(s / 86400)} d ago`; }
function iconUrl(kind, id) { return id ? `/icon/${kind}/${id}.png` : null; }
function tileHTML(kind, id, letter, cls = "") {
  const url = iconUrl(kind, id);
  const fallback = `<span class="letter">${esc((letter || "?").slice(0, 1))}</span>`;
  return `<span class="tile ${cls}">${url ? `<img src="${url}" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{textContent:${JSON.stringify((letter || "?").slice(0, 1))}}))">` : fallback}</span>`;
}
async function copyText(text) {
  // The Clipboard API needs https or localhost: over plain http, the iPhone app included, it is not there.
  try { await navigator.clipboard.writeText(text); toast("Copied"); return; } catch { /* http or no gesture */ }
  // readOnly keeps the iPhone keyboard down; 16px keeps Safari from zooming in
  const ta = Object.assign(document.createElement("textarea"), { value: text, readOnly: true });
  ta.style.cssText = "position:fixed;top:0;left:0;opacity:0;font-size:16px"; document.body.appendChild(ta);
  ta.focus({ preventScroll: true }); ta.setSelectionRange(0, text.length);
  let ok = false;
  try { ok = document.execCommand("copy"); } catch { /* refused: it can also just return false */ }
  ta.remove();
  if (ok) return toast("Copied");
  $("#sheetcard").innerHTML = `<div class="display">Copy it by hand</div><p class="small muted">This browser blocked the copy. Select the code below and copy it.</p><div class="code">${esc(text)}</div>`;
  $("#sheet").hidden = false; $("#sheetcard").scrollTop = 0;
}

// --- data ---------------------------------------------------------------------------------------------------
async function loadList() {
  const res = await fetch("/api/characters", { cache: "no-store" });
  const d = await res.json();
  state.sync = d.sync; state.list = d.characters;
  // the main first, then Forever, then the highest level and the freshest snapshot
  state.list.sort((a, b) => (b.main - a.main) || ((b.game === "forever") - (a.game === "forever")) || (b.level || 0) - (a.level || 0) || (b.takenAt || 0) - (a.takenAt || 0));
  if (!state.list.find(c => c.key === state.key)) state.key = state.list[0]?.key || null;
  renderSync(); renderWho();
  return d;
}
async function loadCharacter() {
  if (!state.key) { state.data = null; return; }
  const res = await fetch(`/api/character/${encodeURIComponent(state.key)}`, { cache: "no-store" });
  state.data = res.ok ? await res.json() : null;
  if (state.data) { document.documentElement.style.setProperty("--class", state.data.color || "#ffd100"); state.sync = state.data.sync; renderSync(); }
}
let lastMtime = null;
async function refresh(force = false) {
  if (tab() === "path") {
    state.tab = "path";
    document.querySelectorAll("#tabs a").forEach(a => a.classList.toggle("on", a.dataset.tab === "path"));
    await loadForever();
    if (tab() === "path") renderPath(force && !pathState.shown);
    return;
  }
  try {
    const d = await loadList();
    if (force || !state.data || d.sync.fileMtime !== lastMtime || state.data.key !== state.key) {
      lastMtime = d.sync.fileMtime;
      await loadCharacter();
      render();
    }
  } catch (e) { if (window.COMPANION_DEMO) return; $("#synctext").textContent = "server unreachable"; $("#sync").className = "sync bad"; }
}

// --- header ---------------------------------------------------------------------------------------------------
function renderSync() {
  const s = state.sync; const el = $("#sync");
  if (!s) return;
  el.className = "sync " + (s.macReachable ? "ok" : "bad");
  $("#synctext").textContent = s.macReachable ? ago(s.syncedAt) : (s.mode === "ssh" ? "game Mac away" : "no game folder");
  el.title = s.lastError || s.hint;
  el.onclick = () => toast(s.hint);
}
// the header: the character's face, name and level; tap to switch when there are several
function setMe(name, kicker, art, many) {
  $("#men").textContent = name || "Companion";
  $("#mek").textContent = kicker || "WoW Companion";
  $("#who").classList.toggle("many", !!many);
  const av = $("#avatar");
  if (av.dataset.art === (art || "")) return;
  av.dataset.art = art || "";
  av.textContent = (name || "C")[0];
  if (art) { const img = new Image(); img.alt = ""; img.onload = () => { if (av.dataset.art === art) { av.textContent = ""; av.appendChild(img); } }; img.src = art; }
}
function renderWho() {
  const b = $("#who");
  const me = state.list.find(c => c.key === state.key);
  setMe(me?.name, me ? [me.level ? `Level ${me.level}` : "", me.class, me.game === "forever" ? "WoW Forever" : me.realm].filter(Boolean).join(" · ") : "", me?.cutout, state.list.length > 1);
  if (state.list.length < 2) { b.onclick = null; return; }
  b.onclick = () => {
    const i = state.list.findIndex(c => c.key === state.key);
    state.key = state.list[(i + 1) % state.list.length].key;
    sessionStorage.setItem("companion.key", state.key);
    refresh(true);
  };
}

// --- tabs -----------------------------------------------------------------------------------------------------
function render() {
  const from = state.tab;
  state.tab = tab();
  document.querySelectorAll("#tabs a").forEach(a => a.classList.toggle("on", a.dataset.tab === state.tab));
  const v = $("#view");
  if (state.tab === "path") {
    if (!pathState.payload) { v.innerHTML = ""; refresh(true); return; }
    return renderPath(from !== "path");
  }
  if (from === "path") {
    // back to the retail character: its colour, its header, and its data if this is the first visit
    pathState.shown = null;
    if (state.data) document.documentElement.style.setProperty("--class", state.data.color || "#ffd100");
    renderSync(); renderWho();
    if (!state.data) { v.innerHTML = ""; refresh(true); return; }
  }
  if (!state.data) {
    v.innerHTML = `<div class="empty-state"><div class="display">No character yet</div><p>Log in with the Companion addon on, then type <b>/companion save</b>. The app checks the game's saved file every 15 seconds.</p>${state.sync?.lastError ? `<p class="small dim">${esc(state.sync.lastError)}</p>` : ""}</div>`;
    return;
  }
  v.innerHTML = ({ character, build, keys, guide, journal })[state.tab](state.data);
  wire(v);
  window.scrollTo(0, 0);
}

// the character standing over a pool of light (a cutout from /cutout/<key>.png); the initial when there is no art
function stage(art, name, cls = "") {
  return `<div class="stage ${cls} ${art ? "" : "noart"}"><div class="initial">${esc((name || "?")[0])}</div>${art ? `<img class="art" src="${esc(art)}" alt="" onerror="this.parentNode.classList.add('noart');this.remove()">` : ""}</div>`;
}
// "Chapter 61 — The Heart of Maraudon" → { no: "61", title: "The Heart of Maraudon" }
function splitTitle(t) { const m = /^Chapter\s+(\d+)\s*[—–-]\s*(.+)$/.exec(t || ""); return m ? { no: m[1], title: m[2] } : { no: null, title: t || "" }; }
// paragraphs; a last line that is only a name is the sign-off
const prose = t => esc(t).split(/\n\s*\n/).map((p, i, all) => `<p${i === all.length - 1 && i > 0 && p.trim().split(/\s+/).length <= 3 && !/[.,"]$/.test(p.trim()) ? ' class="signoff"' : ""}>${p.trim()}</p>`).join("");
const longDate = iso => new Date(iso + "T12:00:00").toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
const shortDate = iso => new Date(iso + "T12:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" });
function storyHTML(s, full) {
  const x = splitTitle(s.title);
  return `<div class="eyebrow">${x.no ? `Chapter ${esc(x.no)} · ` : ""}${esc(longDate(s.date))}</div>
    <h2 class="story-title">${esc(x.title)}</h2><div class="rule"></div>
    <div class="chapter">${prose(s.text)}</div>
    <div class="actions"><a class="btn ${full ? "gold" : ""}" href="${esc(s.url)}" target="_blank" rel="noopener">The night in full ↗</a></div>`;
}
// 108,403 → "108.4k": tiles stay one line on a phone
const compact = n => Math.abs(n) >= 10000 ? new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(n).toLowerCase() : Number(n).toLocaleString("en-US");
const hm = sec => { const h = Math.floor(sec / 3600), m = Math.round((sec % 3600) / 60); return h ? `${h}h ${m}m` : `${m}m`; };
const profHTML = p => `<div class="prof"><div class="top-line">${esc(p.name)}<span>${p.rank} / ${p.max}</span></div><div class="bar"><i style="width:${p.max ? Math.min(100, p.rank / p.max * 100) : 0}%"></i></div></div>`;
const goldOf = c => c == null ? "" : `${Math.floor(c / 10000)}g ${Math.floor(c / 100) % 100}s`;
function foreverBlock(f) {
  if (!f) return "";
  const pct = f.xpMax ? Math.min(100, Math.round(f.xp / f.xpMax * 100)) : 0;
  const day = f.day;
  return `
  <div class="card">
    ${f.xpMax ? `<div class="xpline"><span><b>${(f.xp || 0).toLocaleString()}</b> / ${f.xpMax.toLocaleString()} xp</span><span>${pct}%</span></div>
    <div class="xpbar"><i style="width:${pct}%"></i></div>
    <div class="small muted" style="margin:8px 0 6px">${(f.xpMax - f.xp).toLocaleString()} xp to the next level</div>` : ""}
    ${f.zone ? `<div class="row"><div class="t"><div class="n">${esc(f.subzone ? f.subzone + ", " : "")}${esc(f.zone)}</div><div class="d">where he stood at the last save${f.hearth ? ` · hearth: ${esc(f.hearth)}` : ""}</div></div></div>` : ""}
    ${f.plan ? `<div class="row"><div class="t"><div class="n">${esc(f.plan.title)}</div><div class="d">the path for the next session · <a href="#path" style="color:var(--gold);font-weight:600">open the Path</a></div></div></div>` : ""}
  </div>
  ${day ? `<h2>Today</h2><div class="stats">${[["xp", "XP"], ["kills", "Kills"], ["turnedIn", "Quests"], ["deaths", "Deaths"]].filter(([k]) => day[k] != null).map(([k, l]) => `<div class="stat"><div class="v">${compact(day[k])}</div><div class="k">${l}</div></div>`).join("")}${day.seconds ? `<div class="stat"><div class="v">${hm(day.seconds)}</div><div class="k">Played</div></div>` : ""}</div>` : ""}
  ${f.professions?.length ? `<h2>Professions</h2><div class="card">${f.professions.map(profHTML).join("")}</div>` : ""}`;
}

function character(d) {
  const m = d.model, c = m.character, s = m.stats || {}, f = m.forever;
  const hero = d.hero || d.portrait;
  const gearBySlot = Object.fromEntries(m.gear.map(g => [g.slot, g]));
  const slot = id => {
    const g = gearBySlot[id];
    if (!g) return `<div class="slot"><span class="tile empty"></span><div class="t"><div class="n dim">${SLOT_NAMES[id]}</div></div></div>`;
    return `<a class="slot q-${g.quality}" href="${esc(g.href)}" target="_blank" rel="noopener">${tileHTML("item", g.itemId, g.name)}<div class="t"><div class="n">${esc(g.name)}</div><div class="s">${SLOT_NAMES[id]}${g.ilvl ? ` · ${g.ilvl}` : ""}</div></div></a>`;
  };
  const art = d.cutout || hero;
  const tiles = [["Level", c.level], ["Item level", c.ilvl], ["Gold", f?.money != null ? goldOf(f.money) : null], ["Mounts", c.mounts], ["Points", c.achievementPoints]].filter(([, v]) => v != null && v !== "");
  return `
  ${stage(art, c.name)}
  <div class="card rise">
    <span class="badge-gold">${d.game === "forever" ? "WoW Forever" : esc(c.realm || "Retail")}</span>
    <div class="hero-name" style="margin-top:10px">${esc(c.name)}</div>
    <div class="hero-line">${esc(c.title ? c.title + " · " : "")}${esc(c.line)}</div>
    <div class="hero-sub">${[d.game === "forever" ? c.realm : "", c.faction, c.guild ? `<${c.guild}>` : ""].filter(Boolean).map(esc).join(" · ")}</div>
    <div class="stats" style="margin-top:14px">${tiles.slice(0, 3).map(([k, v]) => `<div class="stat"><div class="v">${esc(typeof v === "number" ? v.toLocaleString() : v)}</div><div class="k">${k}</div></div>`).join("")}</div>
    <div class="pills">
      ${c.hero ? `<span class="pill">${esc(c.hero)}</span>` : ""}
      ${tiles.slice(3).map(([k, v]) => `<span class="pill"><b>${esc(Number(v).toLocaleString())}</b> ${k.toLowerCase()}</span>`).join("")}
      <span class="pill">snapshot <b>${m.meta.takenAt ? ago(m.meta.takenAt * 1000) : "?"}</b></span>
    </div>
  </div>
  ${foreverBlock(f)}
  ${Object.keys(s).length ? `<h2>Stats</h2>` : ""}
  <div class="stats">${STAT_ORDER.filter(([k]) => s[k] != null).map(([k, label]) => `<div class="stat"><div class="v">${typeof s[k] === "number" ? (s[k] % 1 ? s[k].toFixed(1) : s[k].toLocaleString()) : esc(s[k])}</div><div class="k">${label}</div></div>`).join("")}</div>
  <h2>Gear</h2>
  <div class="card doll">
    <div>${LEFT.map(slot).join("")}</div><div>${RIGHT.map(slot).join("")}</div>
    <div class="weapons">${slot("mainHand")}${slot("offHand")}${gearBySlot.ranged ? slot("ranged") : ""}</div>
  </div>
  ${m.mog ? `<h2>Look</h2><div class="card"><div class="small muted">Mogshot code: paste into Mogshot or Transmogify for a cutout.</div><div class="code">${esc(m.mog.code)}</div><div class="actions"><button class="btn" data-copy="${esc(m.mog.code)}">Copy code</button></div></div>` : ""}`;
}

function build(d) {
  const t = d.model.talents;
  if (!t && d.game === "forever" && d.model.forever?.kitAt) return `<div class="empty-state"><div class="display">No talents came back</div><p>The add-on saved ${esc(d.name)}'s bars and gear, but the game answered with no talents.</p></div>`;
  if (!t && d.game === "forever") return foreverEmpty("Talents", "talents");
  if (!t) return `<div class="empty-state"><div class="display">No talents yet</div><p>Take a snapshot in game: /companion snap, then /companion save.</p></div>`;
  const groups = [["hero", t.hero ? `Hero: ${t.hero}` : "Hero talents"], ["spec", `${d.model.character.spec || "Spec"} talents`], ["class", `${d.model.character.class} talents`]];
  const loadouts = d.loadouts || [];
  const bySpec = {};
  for (const l of loadouts) (bySpec[l.spec || "?"] ||= []).push(l);
  // Forever: one code, for the talents as they stand (Kit.lua's talents.importString); it has no saved loadouts.
  const codeHTML = d.game !== "forever" ? "" : `
  <h2>Talent code</h2>
  <div class="card">${t.importString ? `<div class="small muted">Copy it, then paste it into the talent window's import box in game.</div><div class="code">${esc(t.importString)}</div><div class="actions"><button class="btn gold" data-copy="${esc(t.importString)}">Copy code</button></div>`
    : `<div class="small muted">No code saved yet. Type <b>/reload</b> in game to save the talents again.</div>`}</div>`;
  const loadoutsHTML = d.game === "forever" && !loadouts.length ? "" : `
  <h2>Loadouts</h2>
  ${loadouts.length ? Object.entries(bySpec).map(([spec, ls]) => `<div class="card"><h3>${esc(spec)}</h3>${ls.map(l => `
    <div class="row"><div class="t"><div class="n">${esc(l.name)} ${l.active ? '<span class="rank" style="color:var(--uncommon)">active</span>' : ""}</div><div class="d">${l.importString ? "Import string ready" : "Open this spec once in game to capture it"}</div></div>
      ${l.importString ? `<button class="btn" data-copy="${esc(l.importString)}">Copy</button>` : ""}</div>`).join("")}</div>`).join("")
    : `<div class="card"><div class="row"><div class="t"><div class="n">${esc(d.model.character.spec || "Current spec")} ${t.loadout ? "· " + esc(t.loadout) : ""}</div><div class="d">${t.importString ? "Import string ready. Every spec's saved loadouts appear once the Companion addon is on." : "No import string yet."}</div></div>
      ${t.importString ? `<button class="btn" data-copy="${esc(t.importString)}">Copy</button>` : ""}</div>
      ${t.calcUrl ? `<div class="actions"><a class="btn" href="${esc(t.calcUrl)}" target="_blank" rel="noopener">Open in Wowhead</a></div>` : ""}</div>`}`;
  return `${codeHTML}${loadoutsHTML}
  ${groups.map(([kind, title]) => {
    const nodes = t.nodes.filter(n => n.kind === kind);
    if (!nodes.length) return "";
    return `<h2>${esc(title)}</h2><div class="card">${nodes.map(n => `
      <div class="row toggle">${tileHTML("spell", n.spellId, n.name)}<div class="t"><div class="n">${esc(n.name)} ${n.maxRank > 1 ? `<span class="rank">${n.rank}/${n.maxRank}</span>` : ""}</div><div class="d short">${esc((n.desc || "").split("\n")[0].slice(0, 90))}${(n.desc || "").length > 90 ? "…" : ""}</div><div class="d full">${esc(n.desc)}</div></div></div>`).join("")}</div>`;
  }).join("")}`;
}

// The Keys tab is the game's character screen. Character: the character in 3D (drag to turn) with the gear around
// them as the game lays it out, and their attributes. Spellbook: every attack and spell, its key in the corner.
const ATTRS = [["strength", "Strength"], ["agility", "Agility"], ["stamina", "Stamina"], ["intellect", "Intellect"], ["spirit", "Spirit"], ["armor", "Armor"], ["health", "Health"], ["crit", "Crit", 1], ["haste", "Haste", 1], ["mastery", "Mastery", 1], ["versatility", "Versatility", 1]];
let viewer = null;
function loadViewer() { return viewer ||= import("/vendor/model-viewer.min.js").catch(() => { viewer = null; }); }
const keyLabel = k => String(k || "").replace(/shift-/gi, "⇧").replace(/ctrl-/gi, "⌃").replace(/alt-/gi, "⌥").replace(/BUTTON(\d)/, "M$1");

function keys(d) {
  const m = d.model, acts = m.actions || {};
  if (d.game === "forever" && !Object.keys(acts).length && !m.gear.length) return foreverEmpty("Keys", "gear, action bars and keybinds");
  const sub = location.hash.split("/")[1];             // #keys/spellbook opens the book
  state.pane = sub === "spellbook" || sub === "character" ? sub : state.pane || "character";
  const shot = latestShot(m);                         // the tab stands in his own world: the last screenshot, frosted
  return (shot ? `<div class="world" aria-hidden="true"><img src="${esc(shot.shot)}" alt=""></div>` : "")
    + `<div class="seg" role="tablist">${[["character", "Character"], ["spellbook", "Spellbook"]].map(([id, label]) =>
      `<button role="tab" aria-selected="${state.pane === id}" data-pane="${id}">${label}</button>`).join("")}</div>`
    + (state.pane === "spellbook" ? spellbook(m) : armory(d, shot));
}

function latestShot(m) {
  let best = null;
  for (const g of m.journal || []) for (const e of g.entries || [g]) if (e.kind === "photo" && e.shot && (!best || e.t > best.t)) best = e;
  return best;
}

function itemTip(g, id) {
  if (!id) return `<div class="itip hint">Drag to turn him · tap a slot</div>`;
  if (!g) return `<div class="itip hint">Nothing in ${esc(SLOT_NAMES[id])}</div>`;
  const q = g.quality ? g.quality[0].toUpperCase() + g.quality.slice(1) : "";
  return `<a class="itip q-${esc(g.quality)}" href="${esc(g.href)}" target="_blank" rel="noopener">
    <span class="frame q-${esc(g.quality)}"><img src="${iconUrl("item", g.itemId)}" alt=""></span>
    <span class="tt"><span class="n">${esc(g.name)}</span>${g.ilvl ? `<span class="y">Item Level ${g.ilvl}</span>` : ""}
      <span class="w2"><span>${esc(SLOT_NAMES[id])}</span><span>${esc(q)}</span></span><span class="go">View on Wowhead ›</span></span></a>`;
}

const STAT_GROUPS = [["Attributes", ["strength", "agility", "stamina", "intellect", "spirit"]], ["Defense", ["armor", "health"]], ["Enhancements", ["crit", "haste", "mastery", "versatility"]]];

function armory(d, shot) {
  const m = d.model, c = m.character, s = m.stats || {};
  const by = Object.fromEntries(m.gear.map(g => [g.slot, g]));
  const slot = id => {
    const g = by[id];
    return `<button class="frame aslot ${g ? `q-${esc(g.quality)}` : "empty"} ${state.slot === id ? "on" : ""}" data-slot="${id}" aria-label="${esc(SLOT_NAMES[id])}${g ? `: ${esc(g.name)}` : ""}">${g ? `<img src="${iconUrl("item", g.itemId)}" alt="" loading="lazy">` : ""}</button>`;
  };
  const worn = m.gear.filter(g => g.ilvl && g.slot !== "shirt" && g.slot !== "tabard");
  const ilvl = c.ilvl || (worn.length ? Math.round(worn.reduce((n, g) => n + g.ilvl, 0) / worn.length) : null);
  const label = Object.fromEntries(ATTRS.map(([k, l, pct]) => [k, [l, pct]]));
  const groups = STAT_GROUPS.map(([title, ks]) => [title, ks.filter(k => s[k] != null)]).filter(([, ks]) => ks.length);
  return `<section class="armory">
    <header class="aname" ${d.color ? `style="--class-color:${esc(d.color)}"` : ""}><div class="display">${esc(c.name)}</div><div class="flour"><i></i><b></b><i></i></div>
      <div class="line">Level ${esc(c.level)} ${esc(c.race)} <span class="cls">${esc(c.class)}</span></div></header>
    <div class="acol glass">${LEFT.map(slot).join("")}</div>
    <div class="astage"><div class="halo"></div><div class="pedestal"></div>
      <model-viewer src="/model/${encodeURIComponent(d.key)}.glb" ${d.cutout ? `poster="${esc(d.cutout)}"` : ""} alt="${esc(c.name)} in 3D"
        camera-controls disable-pan disable-zoom disable-tap touch-action="pan-y" interaction-prompt="none" autoplay
        auto-rotate auto-rotate-delay="2000" rotation-per-second="16deg" camera-orbit="25deg 84deg auto" min-camera-orbit="auto 70deg auto" max-camera-orbit="auto 96deg auto"
        field-of-view="23deg" shadow-intensity="1.4" shadow-softness=".8" exposure="1.2"></model-viewer>
      ${ilvl ? `<div class="ilvl glass"><b>${ilvl}</b><span>item level</span></div>` : ""}</div>
    <div class="acol glass">${RIGHT.map(slot).join("")}</div>
    <div class="aweap glass">${slot("mainHand")}${slot("offHand")}${slot("ranged")}</div>
  </section>
  <div id="itip">${itemTip(by[state.slot], state.slot)}</div>
  ${groups.length ? `<section class="astats glass">${groups.map(([title, ks]) => `<div class="sh">${title}</div>${ks.map(k => {
    const [l, pct] = label[k];
    return `<p class="arow"><span>${l}</span><b>${pct ? `${Number(s[k]).toFixed(1)}%` : Number(s[k]).toLocaleString()}</b></p>`;
  }).join("")}`).join("")}</section>` : ""}
  ${m.meta?.takenAt ? `<div class="asof">as he stood ${ago(m.meta.takenAt * 1000)}${shot?.zone ? ` · backdrop: ${esc(shot.zone)}` : ""}</div>` : ""}`;
}

function spellbook(m) {
  const acts = Object.values(m.actions || {});
  if (!acts.length) return `<div class="empty-state"><div class="display">No bars yet</div></div>`;
  // the order the keys come in on the keyboard (1 to =, then the letters), modified keys after their plain ones
  const order = [];
  for (const layer of m.keyboard?.layers || []) for (const row of m.keyboard.rows) for (const k of row) if (layer.keys[k]) order.push(layer.keys[k].binding);
  const rank = a => Math.min(...(a.keys || []).map(k => { const j = order.indexOf(k); return j < 0 ? 999 : j; }), 999);
  const sorted = acts.slice().sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
  const icon = a => a.spellId ? iconUrl("spell", a.spellId) : a.mountSpell ? iconUrl("spell", a.mountSpell) : a.itemId ? iconUrl("item", a.itemId) : null;
  const KIND = { item: "Item", macro: "Macro", mount: "Mount", companion: "Pet", equipmentset: "Equipment set", flyout: "Flyout" };
  const line = a => { const t = String(a.desc || a.tip || "").replace(/\s+/g, " ").trim(); return t ? t.split(/(?<=\.)\s/)[0] : KIND[a.kind] || "On your bars"; };
  const entry = a => {
    const url = icon(a), k = (a.keys || [])[0];
    return `<button class="spell ${k ? "" : "unbound"}" data-action="${esc(a.id)}" data-binding="${esc(k || "")}">
      <span class="frame ic">${url ? `<img src="${url}" alt="" loading="lazy">` : `<span class="letter">${esc(a.name[0])}</span>`}${k ? `<span class="hk">${esc(keyLabel(k))}</span>` : ""}</span>
      <span class="tx"><span class="nm">${esc(a.name)}</span><span class="ds">${esc(line(a))}</span></span></button>`;
  };
  const spells = sorted.filter(a => a.kind === "spell"), rest = sorted.filter(a => a.kind !== "spell");
  const bound = spells.filter(a => (a.keys || []).length).length;
  return `<section class="bookpage glass"><div class="sh">Abilities <em>${bound} on keys · ${spells.length - bound} not</em></div><div class="book">${spells.map(entry).join("")}</div></section>
    ${rest.length ? `<section class="bookpage glass"><div class="sh">Also on your bars</div><div class="book">${rest.map(entry).join("")}</div></section>` : ""}
    <div class="asof">Tap one to read it in full.</div>`;
}

function guide(d) {
  const g = d.model.guide;
  if (!g && d.game === "forever") return `<div class="empty-state"><div class="display">No Forever guide yet</div><p>There is no rotation guide for a level ${esc(d.level)} ${esc(d.class)} yet. The Path tab is the plan for the next session.</p></div>`;
  if (!g) return `<div class="empty-state"><div class="display">No guide for this spec yet</div><p>Guides are one Lua file each in the addon's Guides folder. Feral Druid and Marksmanship Hunter are in; more are welcome as pull requests.</p></div>`;
  // the full binding, modifiers as symbols: the guide has no layer to imply them ("Shift-1" → "⇧1")
  const keyBadge = s => s.key ? `<span class="badge">${esc(s.key.replace(/Shift-/g, "⇧").replace(/Ctrl-/g, "⌃").replace(/Alt-/g, "⌥"))}</span>` : `<span class="badge none">no key</span>`;
  return `
  <h1 style="margin-top:6px">${esc(g.title)}</h1>
  <div class="muted small">Patch ${esc(g.patch || "?")} · updated ${esc(g.updated || "?")}</div>
  <p style="margin-top:8px">${esc(g.summary)}</p>
  ${g.hero ? `<div class="pills"><span class="pill">Hero: <b>${esc(g.hero.name)}</b> at ${g.hero.level}</span></div>` : ""}
  ${g.opener ? `<h2>Opener</h2><div class="card"><div class="muted small" style="margin-bottom:8px">${esc(g.opener.note || "")}</div><div class="steps">${g.opener.steps.map((s, i) => `${i ? '<span class="arrow">›</span>' : ""}<span class="step">${tileHTML("spell", s.spellId, s.name)}${esc(s.name)} ${keyBadge(s)}</span>`).join("")}</div></div>` : ""}
  ${g.priorities.map(l => `<h2>${esc(l.title)}</h2><div class="card">${l.steps.map((s, i) => `<div class="row"><span class="num">${i + 1}</span>${tileHTML("spell", s.spellId, s.name)}<div class="t"><div class="n">${esc(s.name)}</div><div class="d">${esc(s.when)}</div></div>${keyBadge(s)}</div>`).join("")}</div>`).join("")}
  ${g.talents.length ? `<h2>Talents, in order</h2><div class="card">${g.talents.map(t => `<div class="row">${tileHTML("spell", t.spellId, t.name)}<div class="t"><div class="n">${esc(t.name)} <span class="rank ${t.learned ? "learned" : t.status}">${t.learned ? "learned" : t.status}</span></div><div class="d">${esc(t.why)}</div></div></div>`).join("")}</div>` : ""}
  ${g.habits.length ? `<h2>Habits</h2><div class="card">${g.habits.map(h => `<div class="row"><div class="t"><div class="n">${esc(h.title)}</div><div class="d">${esc(h.text)}</div></div></div>`).join("")}</div>` : ""}
  ${g.unbound.length ? `<div class="card" style="border-color:#ff555566"><b>Not on a bound key:</b> ${g.unbound.map(esc).join(", ")}. Put them on your bars so the guide can show the key.</div>` : ""}`;
}

function foreverEmpty(what, thing) {
  return `<div class="empty-state"><div class="display">${esc(what)}: waiting for the game</div><p>The WoW Forever Guide add-on saves ${esc(state.data.name)}'s ${esc(thing)} now. Log out to the character screen and back in once (the game only sees a new add-on file that way), wait five seconds, then type <b>/reload</b>. The app picks it up within 15 seconds.</p></div>`;
}

function journal(d) {
  const days = d.model.journal || [];
  const latest = days[0];
  const stories = d.stories || [];
  const chapter = latest && d.chapters?.[latest.day];
  const line = e => `<div class="speech ${e.self ? "self" : ""} ${e.channel === "emote" ? "emote" : ""}"><span class="who">${esc(e.speaker || "")}${e.channel && e.channel !== "say" ? ` · ${esc(e.channel)}` : ""}</span>${esc(e.title)}</div>`;
  const entry = e => `<div class="entry ${e.quote ? "quote" : ""} ${e.source === "phone" ? "phone" : ""}"><div class="when">${esc(e.time)}</div><div class="what">
      <div class="title"><span class="glyph">${GLYPH[e.kind] || "•"}</span>${esc(e.title)}</div>
      ${e.text ? `<div class="text">${esc(e.text)}</div>` : ""}
      ${e.zone || e.level ? `<div class="meta">${esc(e.zone || "")}${e.level ? ` · level ${e.level}` : ""}</div>` : ""}
      ${e.shot ? `<img src="${esc(e.shot)}" alt="" loading="lazy">` : ""}</div></div>`;
  // what was said aloud, folded into scenes: one line in the log per conversation, open it to read it
  const dayHTML = day => {
    const out = [];
    for (let i = 0; i < day.entries.length; i++) {
      if (day.entries[i].kind !== "chat") { out.push(entry(day.entries[i])); continue; }
      const run = [];
      while (i < day.entries.length && day.entries[i].kind === "chat") run.push(day.entries[i++]);
      i--;
      const who = [...new Set(run.filter(e => !e.self).map(e => e.speaker).filter(Boolean))];
      const mine = run.some(e => e.self);
      out.push(`<div class="entry"><div class="when">${esc(run[run.length - 1].time)}</div><div class="what"><details class="scene">
        <summary><span class="glyph">❝</span>${mine ? "A scene" : "Overheard"}${who.length ? ` with ${esc(who.slice(0, 3).join(", "))}${who.length > 3 ? ` and ${who.length - 3} more` : ""}` : ""} <span class="muted">· ${run.length} line${run.length === 1 ? "" : "s"}</span></summary>
        ${run.slice().reverse().map(line).join("")}</details></div></div>`);
    }
    return out.join("");
  };
  const top = stories[0];
  const storyCard = top ? `
  <article class="card story">${storyHTML(top, true)}</article>
  ${stories.length > 1 ? `<div class="sec">Earlier chapters<span class="aside">${stories.length - 1}</span></div>
  <div class="shelf">${stories.slice(1).map((s, i) => { const x = splitTitle(s.title); return `<button class="spine" data-story="${i + 1}"><span class="no">${x.no ? esc(x.no) : "✦"}</span><span class="ti">${esc(x.title)}</span><span class="dt">${esc(shortDate(s.date))}</span></button>`; }).join("")}</div>` : ""}`
  : `<div class="card"><h3 style="margin-top:0">${latest ? esc(latest.day) : "Tonight"}'s chapter</h3>
    <div class="chapter ${chapter ? "" : "empty"}" id="chapter">${chapter ? prose(chapter.text) : "Nothing written yet. The chapter is drawn from the newest day in the journal, chat included."}</div>
    <div class="actions"><button class="btn ${chapter ? "" : "gold"}" id="writechapter" ${latest ? "" : "disabled"}>${chapter ? "Write it again" : "Write the chapter"}</button></div></div>`;
  return `
  ${storyCard}
  <details class="card compose"><summary>Add a note for tonight's chapter</summary><textarea id="note" placeholder="What happened, what you'd remember…"></textarea><div class="actions"><button class="btn gold" id="savenote">Save note</button></div></details>
  ${days.length ? `<h3 class="sub">The log</h3>` + days.map(day => `<div class="day"><h3>${esc(day.day)}</h3>${dayHTML(day)}</div>`).join("") : `<div class="empty-state"><p>The journal fills itself: levels, zones, bosses, deaths, mounts, your notes and what is said aloud around you.</p></div>`}`;
}

// --- wiring -----------------------------------------------------------------------------------------------
function wire(v) {
  v.querySelectorAll("[data-copy]").forEach(b => b.addEventListener("click", () => copyText(b.dataset.copy)));
  v.querySelectorAll(".row.toggle").forEach(r => r.addEventListener("click", () => r.classList.toggle("open")));
  v.querySelectorAll("[data-layer]").forEach(b => b.addEventListener("click", () => { state.layer = b.dataset.layer; render(); }));
  v.querySelectorAll(".spell[data-action]").forEach(k => k.addEventListener("click", () => sheet(k.dataset.action, k.dataset.binding)));
  v.querySelectorAll("[data-pane]").forEach(b => b.addEventListener("click", () => { location.hash = `keys/${b.dataset.pane}`; }));
  // a slot only changes the tooltip: a full render would reload the model and stop its turn
  v.querySelectorAll("[data-slot]").forEach(b => b.addEventListener("click", () => {
    state.slot = state.slot === b.dataset.slot ? null : b.dataset.slot;
    v.querySelectorAll("[data-slot]").forEach(o => o.classList.toggle("on", o.dataset.slot === state.slot));
    const g = state.data.model.gear.find(x => x.slot === state.slot);
    $("#itip", v).innerHTML = itemTip(g, state.slot);
  }));
  if ($("model-viewer", v)) loadViewer();
  v.querySelectorAll("[data-story]").forEach(b => b.addEventListener("click", () => {
    const s = state.data.stories?.[+b.dataset.story];
    if (!s) return;
    $("#sheetcard").innerHTML = storyHTML(s, true);
    $("#sheet").hidden = false; $("#sheetcard").scrollTop = 0;
  }));
  const save = $("#savenote", v);
  if (save) save.addEventListener("click", async () => {
    const text = $("#note", v).value.trim();
    if (!text) return toast("Write something first");
    if (window.COMPANION_DEMO) return toast("This is the demo. Install it to keep notes.");
    save.disabled = true;
    const res = await fetch("/api/notes", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: state.key, text }) });
    save.disabled = false;
    if (res.ok) { toast("Noted"); await loadCharacter(); render(); } else toast("Could not save");
  });
  const write = $("#writechapter", v);
  if (write) write.addEventListener("click", async () => {
    if (window.COMPANION_DEMO) return toast("This is the demo. Installed, Claude writes the chapter.");
    write.disabled = true; write.textContent = "Writing…";
    const res = await fetch("/api/chapter", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: state.key, force: true }) });
    const out = await res.json().catch(() => ({}));
    if (res.ok) { await loadCharacter(); render(); } else { write.disabled = false; write.textContent = "Try again"; toast(out.error || "Could not write"); }
  });
}
function sheet(actionId, binding) {
  const a = state.data.model.actions[actionId];
  if (!a) return;
  const url = a.spellId ? iconUrl("spell", a.spellId) : a.mountSpell ? iconUrl("spell", a.mountSpell) : a.itemId ? iconUrl("item", a.itemId) : null;
  $("#sheetcard").innerHTML = `<div class="head"><span class="tile">${url ? `<img src="${url}" alt="">` : esc(a.name[0])}</span><div><div class="n" style="font-weight:600;font-size:17px">${esc(a.name)}</div><div class="muted small">${binding ? esc(keyLabel(binding)) : "not on a key"}${a.keys.length > 1 ? ` · also ${a.keys.filter(k => k !== binding).map(k => esc(keyLabel(k))).join(", ")}` : ""}</div></div></div>
    ${a.tip ? `<div style="margin-top:10px;color:var(--gold)">${esc(a.tip)}</div>` : ""}
    <div class="desc">${esc(a.desc || a.body || "")}</div>`;
  $("#sheet").hidden = false;
}
$("#sheet").addEventListener("click", e => { if (e.target === e.currentTarget) e.currentTarget.hidden = true; });
window.addEventListener("hashchange", render);
document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
setInterval(() => { if (!document.hidden) refresh(); }, 30000);
refresh(true);
