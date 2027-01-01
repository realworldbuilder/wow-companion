// altstar: the phone's view of one character. Vanilla JS, hash-routed tabs, polls the server every 30 s.
const $ = (sel, el = document) => el.querySelector(sel);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const PATH_ON = !!(window.COMPANION && window.COMPANION.path); // the Forever Path tab: only where the server has it
const TABS = ["path", "character", "build", "keys", "guide", "journal"];
const HOME = TABS[0];
const GLYPH = { level: "▲", zone: "◆", achievement: "★", boss: "⚔", death: "☠", mount: "♞", note: "✎", mark: "✎", photo: "◉", spec: "✦", quest: "✓", chat: "❝", dungeon: "⛫", flightpath: "➶", flight: "➶", hearth: "⌂", learned: "✦", loot: "◈", group: "☍" };
const STAT_ORDER = [["health", "Health"], ["agility", "Agility"], ["intellect", "Intellect"], ["strength", "Strength"], ["stamina", "Stamina"], ["armor", "Armor"], ["crit", "Crit %"], ["haste", "Haste %"], ["mastery", "Mastery %"], ["versatility", "Vers %"]];
const LEFT = ["head", "neck", "shoulder", "back", "chest", "shirt", "tabard", "wrist"];
const RIGHT = ["hands", "waist", "legs", "feet", "finger1", "finger2", "trinket1", "trinket2"];
const ALL_SLOTS = ["head", "neck", "shoulder", "back", "chest", "wrist", "hands", "waist", "legs", "feet", "finger1", "finger2", "trinket1", "trinket2", "mainHand", "offHand", "ranged", "shirt", "tabard"];
const SLOT_NAMES = { ranged: "Ranged", head: "Head", neck: "Neck", shoulder: "Shoulder", back: "Back", chest: "Chest", shirt: "Shirt", tabard: "Tabard", wrist: "Wrist", hands: "Hands", waist: "Waist", legs: "Legs", feet: "Feet", finger1: "Ring", finger2: "Ring", trinket1: "Trinket", trinket2: "Trinket", mainHand: "Main hand", offHand: "Off hand" };

// The main (the server marks him: Rambleon on Forever) opens on every visit; tapping the name in the header shows
// someone else until the app is closed. The old per-device memory of the last character is dropped on purpose.
localStorage.removeItem("companion.key");
// Inside the iPhone app (?app=1) the native tab bar is the only bar, and the app says which character (?c=).
const QS = new URLSearchParams(location.search);
const IN_APP = !!QS.get("app");
if (IN_APP) document.documentElement.classList.add("in-app");
// A word to the iPhone app's own frame (ios/Companion WebTab.Coord): which tab to show, when a sheet or a story covers
// the screen. False in a browser, and in a build of the app from before it listened: the page then does it itself.
const shell = (name, msg) => { try { window.webkit.messageHandlers[name].postMessage(msg); return true; } catch { return false; } };
// app=2: the app draws the one bar at the top itself, over this page's own, which stays for the dimmed view under a sheet
if (QS.get("app") === "2") { const t = $(".top"); t.setAttribute("aria-hidden", "true"); t.inert = true; }
// What a page shows while it waits, and what it keeps for a launch with no connection
const SKELETON = `<div class="skel" aria-hidden="true"><i class="a"></i><i class="b"></i><i class="c"></i><i class="d"></i><i class="d"></i></div>`;
const KEEP = "companion.keep";
const state = { list: [], key: QS.get("c") || sessionStorage.getItem("companion.key") || null, data: null, layer: null, tab: null, sync: null, busy: false };

function tab() { const t = location.hash.replace("#", "").split("/")[0]; return TABS.includes(t) ? t : HOME; }
function toast(msg) { const t = document.createElement("div"); t.className = "toast"; t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), 1600); }
function ago(ms) { if (!ms) return "never"; const s = Math.max(0, (Date.now() - ms) / 1000); if (s < 60) return "just now"; if (s < 3600) return `${Math.floor(s / 60)} min ago`; if (s < 86400) return `${Math.floor(s / 3600)} h ago`; return `${daysAgo(ms)} d ago`; }
// whole calendar days, so "2 d ago" means the same on every screen
function daysAgo(ms) { const a = new Date(), b = new Date(ms); a.setHours(12, 0, 0, 0); b.setHours(12, 0, 0, 0); return Math.max(1, Math.round((a - b) / 86400000)); }
function iconUrl(kind, id) { return id ? `/icon/${kind}/${id}.png` : null; }
function tileHTML(kind, id, letter, cls = "") {
  const url = iconUrl(kind, id);
  const fallback = `<span class="letter">${esc((letter || "?").slice(0, 1))}</span>`;
  return `<span class="tile ${cls}">${url ? `<img src="${url}" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{textContent:${esc(JSON.stringify((letter || "?").slice(0, 1)))}}))">` : fallback}</span>`;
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
  $("#sheetcard").innerHTML = `<h2 class="sheet-title">Copy it by hand</h2><p class="small muted">This browser blocked the copy. Select the code below and copy it.</p><div class="code">${esc(text)}</div>`;
  $("#sheet").hidden = false; $("#sheetcard").scrollTop = 0;
}

const MARK = `<img class="mark" src="/apple-touch-icon.png" alt="">`;

// --- data ---------------------------------------------------------------------------------------------------
async function loadList() {
  const res = await fetch("/api/characters", { cache: "no-store" });
  const d = await res.json();
  state.list = d.characters;
  state.sync = state.data?.key === state.key ? state.data.sync : d.sync;     // each game saves on its own clock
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
  if (state.data) {
    document.documentElement.style.setProperty("--class", state.data.color || "#ffd100"); state.sync = state.data.sync; renderSync();
    try { localStorage.setItem(KEEP, JSON.stringify({ list: state.list, data: state.data })); } catch { /* full or private */ }
  }
}
// No connection and nothing on screen yet: the copy this phone kept, else a way to try again
function offline() {
  let kept = null;
  try { kept = JSON.parse(localStorage.getItem(KEEP)); } catch { /* none */ }
  if (kept?.data && (!state.key || kept.data.key === state.key)) {
    state.list = kept.list || []; state.data = kept.data; state.key = kept.data.key; state.sync = kept.data.sync;
    renderWho(); render();
    $("#synctext").textContent = "saved copy"; $("#sync").className = "sync bad";
    return;
  }
  $("#view").innerHTML = `<div class="empty-state">${MARK}<div class="display">Can't connect</div><p>Check this phone's connection, then try again.</p><div class="actions center"><button class="btn gold" id="retry" type="button">Try again</button></div></div>`;
  $("#retry").onclick = () => { $("#view").innerHTML = SKELETON; refresh(true); };
}
let lastMtime = null;
// The first tab is the Path for a Forever character and the Week for a retail one.
const PATH_ICON = $('#tabs a[data-tab="path"] svg').innerHTML;
const chosen = () => state.list.find(c => c.key === state.key);
const onForever = () => PATH_ON && (chosen()?.game === "forever" || !state.list.length);
function markTabs() {
  const first = $('#tabs a[data-tab="path"] span');
  if (first && first.textContent !== (onForever() ? "Path" : "Week")) {
    first.textContent = onForever() ? "Path" : "Week";
    first.previousElementSibling.innerHTML = onForever() ? PATH_ICON : `<rect x="4" y="5" width="16" height="15" rx="2.5"/><path d="M4 10h16M8.5 3v4M15.5 3v4"/>`;
  }
  $('#tabs a[data-tab="guide"]').hidden = onForever();        // no spec guides on Forever
  document.querySelectorAll("#tabs a").forEach(a => a.classList.toggle("on", a.dataset.tab === tab()));
  renderCast();
}
function choose(key) {
  state.key = key;
  sessionStorage.setItem("companion.key", key);
  state.data = null; pathState.shown = null; state.slot = null;
  if (chosen()?.game === "forever") pathState.key = key;
  $("#sheet").hidden = true;
  try { window.webkit?.messageHandlers?.character?.postMessage(key); } catch { /* a browser */ }   // the iPhone app moves its other tabs too
  refresh(true);
}
async function refresh(force = false) {
  if (NEEDS_PAIR) return;
  // a note half typed: new numbers wait until the keyboard is down
  if (!force && $("#view").contains(document.activeElement) && /^(TEXTAREA|INPUT)$/.test(document.activeElement.tagName)) return;
  if (tab() === "path" && PATH_ON) { try { await loadList(); } catch { /* the Path keeps its own copy for offline */ } }
  if (tab() === "path" && onForever()) {
    if (chosen()) pathState.key = state.key;
    state.tab = "path";
    markTabs();
    await loadForever();
    if (tab() === "path" && onForever()) renderPath(force && !pathState.shown);
    return;
  }
  try {
    const d = await loadList();
    if (force || !state.data || d.sync.fileMtime !== lastMtime || state.data.key !== state.key || chosen()?.takenAt !== state.data.takenAt) {
      lastMtime = d.sync.fileMtime;
      await loadCharacter();
      render();
    }
  } catch (e) {
    if (window.COMPANION_DEMO) return;
    $("#synctext").textContent = "server unreachable"; $("#sync").className = "sync bad";
    if (!state.data) offline();
  }
}

// --- header ---------------------------------------------------------------------------------------------------
function renderSync() {
  const s = state.sync; const el = $("#sync");
  if (!s) return;
  const old = s.macReachable && Date.now() - ((chosen()?.takenAt || 0) * 1000 || s.syncedAt || Date.now()) > 7 * 86400000;
  el.className = "sync " + (!state.list.length ? "" : !s.macReachable ? "bad" : old ? "old" : "ok");
  const taken = chosen()?.takenAt;
  $("#synctext").textContent = s.macReachable ? ago(taken ? taken * 1000 : s.syncedAt) : (!state.list.length ? "no save yet" : s.mode === "ssh" ? "game Mac away" : "no game folder");
  if (window.COMPANION?.demo || window.COMPANION_DEMO) { el.className = "sync demo"; $("#synctext").textContent = "demo"; }
  el.title = s.lastError || s.hint;
  el.onclick = () => CLOUD ? cloudSheet() : toast(s.hint);
}
// the header: the character's face, name and level; tap to switch when there are several
function setMe(name, kicker, art, many) {
  $("#men").textContent = name || "altstar";
  $("#mek").textContent = kicker || "";
  $("#who").classList.toggle("many", !!many);
  const av = $("#avatar");
  if (av.dataset.art === (art || "")) return;
  av.dataset.art = art || "";
  av.textContent = (name || "✦")[0];
  if (art) { const img = new Image(); img.alt = ""; img.onload = () => { if (av.dataset.art === art) { av.textContent = ""; av.appendChild(img); faceCrop(img); } }; img.src = art; }
}
// Where the head is across a cutout: the middle of what is drawn in its top fifth. Weapons and capes make the
// picture's own centre wrong for both the header's portrait and the hero.
const faces = new Map();
function faceX(img) {
  if (faces.has(img.src)) return faces.get(img.src);
  let x = .5;
  try {
    const w = 80, h = Math.max(1, Math.round(w * img.naturalHeight / img.naturalWidth)), cv = document.createElement("canvas");
    cv.width = w; cv.height = h;
    const g = cv.getContext("2d", { willReadFrequently: true });
    g.drawImage(img, 0, 0, w, h);
    const rows = Math.max(1, Math.round(h * .2)), px = g.getImageData(0, 0, w, rows).data, cols = new Array(w).fill(0);
    for (let i = 3; i < px.length; i += 4) if (px[i] > 128) cols[(i >> 2) % w]++;
    const half = cols.reduce((a, b) => a + b, 0) / 2;
    let n = 0;
    x = half ? cols.findIndex(v => (n += v) >= half) / w : .5;
  } catch { /* leave it centred */ }
  faces.set(img.src, x);
  return x;
}
function faceCrop(img, box = 40) {
  // the head is about a fifth of a standing figure: scale so it fills the ring
  const height = box * 3.6, width = height * img.naturalWidth / img.naturalHeight;
  Object.assign(img.style, { height: `${height}px`, width: `${width}px`, left: `${box / 2 - faceX(img) * width}px`, top: `${-box / 20}px` });
}
const whoLine = c => [`Level ${c.level ?? "?"} ${c.class || ""}`.trim(), c.game === "retail" ? c.realm : "WoW Forever"].filter(Boolean).join(" · ");
function renderWho() {
  const b = $("#who");
  const me = state.list.find(c => c.key === state.key);
  setMe(me?.name, me ? whoLine(me) : "", me?.cutout, state.list.length > 1);
  b.onclick = state.list.length > 1 ? pickSheet : null;
}
// Everyone in a row under the header, each with their latest news; a tap plays their story (stories.js)
function renderCast() {
  const el = $("#cast"), show = state.list.length > 1 && ["path", "character"].includes(tab());
  el.hidden = !show;
  if (!show) return;
  const now = tab() === "path" && onForever() ? pathState.key || state.key : state.key;
  const label = c => `Level ${c.level ?? "?"}`;
  const sig = JSON.stringify([now, state.list.map(c => [c.key, c.level, c.cutout, c.moments?.headline, isNew(c)])]);
  if (el.dataset.sig === sig) return;
  el.dataset.sig = sig;
  el.innerHTML = state.list.map(c => `<button type="button" data-pick="${esc(c.key)}" class="${c.key === now ? "on" : ""} ${isNew(c) ? "new" : ""}" ${c.key === now ? 'aria-current="true"' : ""}><span class="ring"><span class="avatar">${esc(c.name[0])}</span></span><span class="n">${esc(c.name)}</span>${c.moments ? `<span class="h">${esc(c.moments.headline)}</span>` : ""}${c.moments ? "" : `<span class="l">${esc(label(c))}</span>`}</button>`).join("");
  el.querySelectorAll("[data-pick]").forEach((b, i) => {
    b.onclick = () => state.list[i].moments ? openStories(b.dataset.pick) : choose(b.dataset.pick);
    face($(".avatar", b), state.list[i].cutout);
  });
}
// everyone the app knows, one tap each
function pickSheet() {
  $("#sheetcard").innerHTML = `<h2 class="sheet-title">Characters</h2>${state.list.map(c => `<button class="who-row ${c.key === state.key ? "on" : ""}" data-pick="${esc(c.key)}">
    <span class="avatar">${esc(c.name[0])}</span><span class="t"><b>${esc(c.name)}</b><span>${esc(c.line)} · ${c.game === "forever" ? "WoW Forever" : esc(c.realm)}</span></span></button>`).join("")}`;
  $("#sheetcard").querySelectorAll("[data-pick]").forEach((b, i) => {
    b.onclick = () => choose(b.dataset.pick);
    const art = state.list[i].cutout;
    if (art) { const img = new Image(); img.alt = ""; img.onload = () => { const av = $(".avatar", b); av.textContent = ""; av.appendChild(img); faceCrop(img); }; img.src = art; }
  });
  $("#sheet").hidden = false; $("#sheetcard").scrollTop = 0;
}

// --- tabs -----------------------------------------------------------------------------------------------------
function render() {
  const y = $("#scroll").scrollTop;
  const from = state.tab;
  state.tab = tab();
  markTabs();
  const v = $("#view");
  if (state.tab === "path" && onForever()) {
    if (!pathState.payload) { v.innerHTML = SKELETON; refresh(true); return; }
    return renderPath(from !== "path");
  }
  if (from === "path" && pathState.shown) {
    // back to the retail character: its colour, its header, and its data if this is the first visit
    pathState.shown = null;
    if (state.data) document.documentElement.style.setProperty("--class", state.data.color || "#ffd100");
    renderSync(); renderWho();
    if (!state.data) { v.innerHTML = SKELETON; refresh(true); return; }
  }
  if (!state.data) {
    v.innerHTML = `<div class="empty-state">${MARK}<div class="display">No character yet</div><p>Log in with the altstar add-on switched on, then type <b>/altstar save</b>. Your character shows up here within 15 seconds.</p>${state.sync?.lastError && !/^no Altstar\.lua/.test(state.sync.lastError) ? `<p class="small dim">${esc(state.sync.lastError)}</p>` : ""}</div>`;
    return;
  }
  const place = `${state.key}/${location.hash}`;                             // new numbers on the same page keep your place,
  const same = state.place === place;                                        // what you had open and what you were typing
  const open = same ? [...v.querySelectorAll("details")].map(d => d.open) : [], note = same ? $("#note", v)?.value : "";
  v.innerHTML = ({ path: week, character, build, keys, guide, journal })[state.tab](state.data);
  wire(v);
  v.querySelectorAll("details").forEach((d, i) => { if (open[i]) d.open = true; });
  if (note && $("#note", v)) $("#note", v).value = note;
  $("#scroll").scrollTop = same ? y : 0;
  state.place = place;
}

// The hero every opening page shares: the character in front of their own latest screenshot, the title over their feet,
// then one strip of facts. The first fact is the only gold one.
function heroHTML({ art, shot, name, kicker, live, title, line, sub, facts = [], cls = "" }) {
  const world = shot || null;
  const shown = facts.filter(f => f && f[1] != null && f[1] !== "");
  return `<section class="hero ${cls} ${art ? "" : "noart"} ${world ? "" : "noworld"}"><div class="hero-bg">${world ? `<img class="${world.startsWith("/shots/") ? "shot" : ""}" src="${esc(world)}" alt="" onerror="this.remove()">` : ""}</div>
    <div class="initial">${esc((name || "?")[0])}</div>
    ${art ? `<img class="hero-art" src="${esc(art)}" alt="" onload="this.style.setProperty('--shift', (50 - faceX(this) * 100) * .8 + '%')" onerror="this.parentNode.classList.add('noart');this.remove()">` : ""}
    <div class="hero-t"><span class="kicker ${live ? "live" : ""}">${esc(kicker)}</span><h1>${esc(title)}</h1>${line ? `<p>${esc(line)}</p>` : ""}${sub ? `<p class="sub">${esc(sub)}</p>` : ""}</div></section>
    ${shown.length ? `<dl class="facts">${shown.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(typeof v === "number" ? v.toLocaleString() : v)}</dd></div>`).join("")}</dl>` : ""}`;
}
// "Chapter 61 — The Heart of Maraudon" → { no: "61", title: "The Heart of Maraudon" }
function splitTitle(t) { const m = /^Chapter\s+(\d+)\s*[—–-]\s*(.+)$/.exec(t || ""); return m ? { no: m[1], title: m[2] } : { no: null, title: t || "" }; }
// paragraphs; a last line that is only a name is the sign-off
const prose = t => esc(t).split(/\n\s*\n/).map((p, i, all) => `<p${i === all.length - 1 && i > 0 && p.trim().split(/\s+/).length <= 3 && !/[.,"]$/.test(p.trim()) ? ' class="signoff"' : ""}>${p.trim()}</p>`).join("");
const longDate = iso => new Date(iso + "T12:00:00").toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
const isToday = iso => !iso || new Date(iso + "T12:00:00").toDateString() === new Date().toDateString();
const fullDate = iso => { const d = new Date(iso + "T12:00:00"); return isNaN(d) ? iso : d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }); };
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
    ${f.zone ? `<div class="row"><div class="t"><div class="n">${esc(f.subzone ? f.subzone + ", " : "")}${esc(f.zone)}</div><div class="d">at the last save${f.hearth ? ` · hearth: ${esc(f.hearth)}` : ""}</div></div></div>` : ""}
    ${f.plan ? `<div class="row"><div class="t"><div class="n">${esc(f.plan.title)}</div><div class="d">the path for the next session · <a href="#path" style="color:var(--gold);font-weight:600">open the Path</a></div></div></div>` : ""}
  </div>
  ${day ? `<h2>${isToday(day.day) ? "Today" : `Last played<span class="aside">${esc(shortDate(day.day))}</span>`}</h2><div class="stats">${[["xp", "XP"], ["kills", "Kills"], ["turnedIn", "Quests"], ["deaths", "Deaths"]].filter(([k]) => day[k] != null).map(([k, l]) => `<div class="stat"><div class="v">${compact(day[k])}</div><div class="k">${l}</div></div>`).join("")}${day.seconds ? `<div class="stat"><div class="v">${hm(day.seconds)}</div><div class="k">Played</div></div>` : ""}</div>` : ""}
  ${f.professions?.length ? `<h2>Professions</h2><div class="card">${f.professions.map(profHTML).join("")}</div>` : ""}`;
}

const SECONDARY = [["crit", "Critical strike"], ["haste", "Haste"], ["mastery", "Mastery"], ["versatility", "Versatility"]];
function statsHTML(s) {
  const main = ["agility", "strength", "intellect"].filter(k => s[k] != null).sort((a, b) => s[b] - s[a])[0];
  const cells = [["Health", s.health], [main && main[0].toUpperCase() + main.slice(1), main && s[main]], ["Stamina", s.stamina], ["Armor", s.armor]].filter(([k, v]) => k && v != null);
  const second = SECONDARY.filter(([k]) => s[k] != null);
  if (!cells.length && !second.length) return "";
  const top = Math.max(40, ...second.map(([k]) => s[k]));     // the bars compare with each other, on a 40% scale at least
  return `<h2>Stats<a class="aside" href="#keys">all stats</a></h2><div class="card">
    <div class="quad">${cells.map(([k, v]) => `<div><b>${compact(v)}</b><span>${k}</span></div>`).join("")}</div>
    ${second.map(([k, l]) => `<div class="sbar"><span>${l}</span>${`<div class="bar s-${k}"><i style="width:${pctOf(s[k], top).toFixed(1)}%"></i></div>`}<b>${Number(s[k]).toFixed(1)}%</b></div>`).join("")}</div>`;
}
function gearHTML(d) {
  const by = Object.fromEntries(d.model.gear.map(g => [g.slot, g]));
  if (!d.model.gear.length) return "";
  const levels = worn(d.model.gear).map(g => g.ilvl), low = Math.min(...levels), mixed = levels.length > 3 && low < Math.max(...levels);
  const missing = ALL_SLOTS.filter(id => !by[id] && !["shirt", "tabard", "ranged", "offHand"].includes(id));
  return `<h2>Gear${d.model.character.ilvl ? `<span class="aside">item level ${d.model.character.ilvl}</span>` : ""}</h2><div class="card gear">${ALL_SLOTS.filter(id => by[id]).map(id => {
    const g = by[id], cosmetic = id === "shirt" || id === "tabard";
    return `<a class="gslot q-${esc(g.quality)}" href="${esc(g.href)}" target="_blank" rel="noopener">${tileHTML("item", g.itemId, g.name)}<div class="t"><div class="n">${esc(g.name)}</div><div class="s">${SLOT_NAMES[id]}</div></div>${g.ilvl && !cosmetic ? `<span class="il ${mixed && g.ilvl === low ? "low" : ""}">${g.ilvl}</span>` : ""}</a>`;
  }).join("")}${missing.length ? `<p class="small muted" style="padding-top:10px">Empty: ${missing.map(id => SLOT_NAMES[id]).join(", ")}</p>` : ""}</div>`;
}

function character(d) {
  const m = d.model, c = m.character, s = m.stats || {}, f = m.forever, p = m.progress;
  const gold = f?.money ?? p?.money, got = p?.collections || {};
  const extras = [["Mounts", c.mounts], ["Pets", got.pets], ["Toys", got.toys], ["Achievement points", c.achievementPoints], ["Played", c.played ? hm(c.played) : null]].filter(([, v]) => v);
  return `
  ${heroHTML({ art: d.cutout, shot: d.backdrop, name: c.name, kicker: d.game === "forever" ? "WoW Forever" : "Midnight", title: c.name,
    line: `${c.title ? c.title + " · " : ""}${c.line}`, sub: [c.hero, c.faction, c.guild ? `<${c.guild}>` : ""].filter(Boolean).join(" · "),
    facts: [["Level", c.level], ["Item level", c.ilvl], ["Gold", gold != null ? num(Math.floor(gold / 10000)) : null]] })}
  ${foreverBlock(f)}
  ${gearHTML(d)}
  ${statsHTML(s)}
  ${extras.length ? `<h2>Collected</h2><div class="stats">${extras.map(([k, v]) => `<div class="stat"><div class="v">${esc(typeof v === "number" ? v.toLocaleString() : v)}</div><div class="k">${k}</div></div>`).join("")}</div>` : ""}
  ${m.mog ? `<h2>Look</h2><div class="card"><div class="small muted">Mogshot code: paste into Mogshot or Transmogify for a cutout.</div><div class="code">${esc(m.mog.code)}</div><div class="actions"><button class="btn" data-copy="${esc(m.mog.code)}">Copy code</button></div></div>` : ""}
  <div class="asof">saved ${m.meta.takenAt ? ago(m.meta.takenAt * 1000) : "?"}</div>`;
}

function build(d) {
  const t = d.model.talents;
  if (!t && d.game === "forever" && d.model.forever?.kitAt) return `<div class="empty-state"><div class="display">No talents came back</div><p>The add-on saved ${esc(d.name)}'s bars and gear, but the game answered with no talents.</p></div>`;
  if (!t && d.game === "forever") return foreverEmpty("Talents", "talents");
  if (!t) return `<div class="empty-state"><div class="display">No talents yet</div><p>Take a snapshot in game: /altstar snap, then /altstar save.</p></div>`;
  if (d.game === "forever" && !t.nodes.length) return `<div class="empty-state"><div class="display">No talents yet</div><p>${esc(d.name)} is level ${esc(d.level)} with no talent points spent. They show here after the next save.</p></div>`;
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
    : `<div class="card"><div class="row"><div class="t"><div class="n">${esc(d.model.character.spec || "Current spec")} ${t.loadout ? "· " + esc(t.loadout) : ""}</div><div class="d">${t.importString ? "Import string ready. Every spec's saved loadouts appear once the altstar add-on is on." : "No import string yet."}</div></div>
      ${t.importString ? `<button class="btn" data-copy="${esc(t.importString)}">Copy</button>` : ""}</div>
      ${t.calcUrl ? `<div class="actions"><a class="btn" href="${esc(t.calcUrl)}" target="_blank" rel="noopener">Open in Wowhead</a></div>` : ""}</div>`}`;
  return `${codeHTML}${loadoutsHTML}
  ${groups.map(([kind, title]) => {
    const nodes = t.nodes.filter(n => n.kind === kind);
    if (!nodes.length) return "";
    return `<h2>${esc(title)}</h2><div class="card">${nodes.map(n => `
      <div class="row toggle">${tileHTML("spell", n.spellId, n.name)}<div class="t"><div class="n">${esc(n.name)} ${n.maxRank > 1 ? `<span class="rank">${n.rank}/${n.maxRank}</span>` : ""}</div><div class="d short">${esc((n.desc || "").split("\n")[0])}</div><div class="d full">${esc(n.desc)}</div></div></div>`).join("")}</div>`;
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
  if (!id) return `<div class="itip hint">${state.turns ? "Drag to turn · tap" : "Tap"} a slot to see the item</div>`;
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
    <div class="aweap glass">${(["mainHand", "offHand", "ranged"].some(id => by[id]) ? ["mainHand", "offHand", "ranged"].filter(id => by[id]) : ["mainHand"]).map(slot).join("")}</div>
  </section>
  <div id="itip">${itemTip(by[state.slot], state.slot)}</div>
  ${groups.length ? `<section class="astats glass">${groups.map(([title, ks]) => `<div class="sh">${title}</div>${ks.map(k => {
    const [l, pct] = label[k];
    return `<p class="arow"><span>${l}</span><b>${pct ? `${Number(s[k]).toFixed(1)}%` : Number(s[k]).toLocaleString()}</b></p>`;
  }).join("")}`).join("")}</section>` : ""}
  ${m.meta?.takenAt ? `<div class="asof">saved ${ago(m.meta.takenAt * 1000)}${shot?.zone ? ` · backdrop: ${esc(shot.zone)}` : ""}</div>` : ""}`;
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
  if (!g) return `<div class="empty-state"><div class="display">No guide for this spec yet</div><p>Guides are one Lua file each in the add-on's Guides folder. Feral Druid and Marksmanship Hunter are in; more are welcome as pull requests.</p></div>`;
  // the full binding, modifiers as symbols: the guide has no layer to imply them ("Shift-1" → "⇧1")
  const keyBadge = s => s.key ? `<span class="badge">${esc(s.key.replace(/Shift-/g, "⇧").replace(/Ctrl-/g, "⌃").replace(/Alt-/g, "⌥"))}</span>` : `<span class="badge none">no key</span>`;
  return `
  <h1 style="margin-top:6px">${esc(g.title)}</h1>
  <div class="muted small">Patch ${esc(g.patch || "?")} ${g.updated ? ` · updated ${esc(fullDate(g.updated))}` : ""}</div>
  <p style="margin-top:8px">${esc(g.summary)}</p>
  ${g.hero ? `<div class="pills"><span class="pill">Hero: <b>${esc(g.hero.name)}</b> at ${g.hero.level}</span></div>` : ""}
  ${g.opener ? `<h2>Opener</h2><div class="card">${g.opener.note ? `<p class="small muted" style="margin-bottom:8px">${esc(g.opener.note)}</p>` : ""}${g.opener.steps.map((s, i) => `<div class="row"><span class="num">${i + 1}</span>${tileHTML("spell", s.spellId, s.name)}<div class="t"><div class="n">${esc(s.name)}</div></div>${keyBadge(s)}</div>`).join("")}</div>` : ""}
  ${g.priorities.map(l => `<h2>${esc(l.title)}</h2><div class="card">${l.steps.map((s, i) => `<div class="row"><span class="num">${i + 1}</span>${tileHTML("spell", s.spellId, s.name)}<div class="t"><div class="n">${esc(s.name)}</div><div class="d">${esc(s.when)}</div></div>${keyBadge(s)}</div>`).join("")}</div>`).join("")}
  ${g.talents.length ? `<h2>Talents, in order</h2><div class="card">${g.talents.map(t => `<div class="row">${tileHTML("spell", t.spellId, t.name)}<div class="t"><div class="n">${esc(t.name)} <span class="rank ${t.learned ? "learned" : t.status}">${t.learned ? "learned" : t.status}</span></div><div class="d">${esc(t.why)}</div></div></div>`).join("")}</div>` : ""}
  ${g.habits.length ? `<h2>Habits</h2><div class="card">${g.habits.map(h => `<div class="row"><div class="t"><div class="n">${esc(h.title)}</div><div class="d">${esc(h.text)}</div></div></div>`).join("")}</div>` : ""}
  ${g.unbound.length ? `<div class="card" style="border-color:rgba(255,154,77,.35)"><b>Not on a bound key:</b> ${g.unbound.map(esc).join(", ")}. Put them on your bars so the guide can show the key.</div>` : ""}`;
}

function foreverEmpty(what, thing) {
  return `<div class="empty-state"><div class="display">${esc(what)}: waiting for the game</div><p>The WoW Forever Guide add-on saves ${esc(state.data.name)}'s ${esc(thing)} now. Log out to the character screen and back in once (the game only sees a new add-on file that way), wait five seconds, then type <b>/reload</b>. The app picks it up within 15 seconds.</p></div>`;
}

// "Wednesday, November 25, 2026" → "November 25"
const logDay = t => { const d = new Date(t); return isNaN(d) ? t : d.toLocaleDateString("en-US", { month: "long", day: "numeric" }); };
function journal(d) {
  const days = d.model.journal || [];
  const latest = days[0];
  const stories = d.stories || [];
  const chapter = latest && d.chapters?.[latest.day];
  const line = e => `<div class="speech ${e.self ? "self" : ""} ${e.channel === "emote" ? "emote" : ""}"><span class="who">${esc(e.speaker || "")}${e.channel && e.channel !== "say" ? ` · ${esc(e.channel)}` : ""}</span>${esc(e.title)}</div>`;
  const entry = e => `<div class="entry ${e.quote ? "quote" : ""} ${e.source === "phone" ? "phone" : ""} ${e.time ? "" : "untimed"}">${e.time ? `<div class="when">${esc(e.time)}</div>` : ""}<div class="what">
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
  : `<div class="card"><h3>${latest ? `The chapter for ${esc(logDay(latest.day))}` : "Tonight's chapter"}</h3>
    <div class="chapter ${chapter ? "" : "empty"}" id="chapter">${chapter ? prose(chapter.text) : CLOUD ? "Not written yet." : "Not written yet. It is drawn from that day's journal, chat included."}</div>
    <div class="actions"><button class="btn ${chapter ? "" : "gold"}" id="writechapter" ${latest ? "" : "disabled"}>${chapter ? "Write it again" : "Write the chapter"}</button></div></div>`;
  return `
  ${storyCard}
  <details class="card compose"><summary>Add a note for tonight's chapter</summary><textarea id="note" placeholder="What happened, what you'd remember…"></textarea><div class="actions"><button class="btn gold" id="savenote">Save note</button></div></details>
  ${days.length ? `<h2>The log</h2>` + days.map(day => `<div class="day"><h3>${esc(day.day)}</h3>${dayHTML(day)}</div>`).join("") : `<div class="empty-state"><p>Nothing here yet. The journal fills itself as you play: levels, zones, bosses, deaths, mounts, your notes and what is said aloud around you.</p></div>`}`;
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
  const model = $("model-viewer", v);
  state.turns = false;
  if (model) {
    loadViewer();                                                            // only a model that arrived can be turned
    model.addEventListener("load", () => { state.turns = true; if (!state.slot) $("#itip", v).innerHTML = itemTip(); });
  }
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
    if (res.ok) { toast("Noted"); $("#note", v).value = ""; await loadCharacter(); render(); } else toast("Could not save");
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
window.addEventListener("hashchange", () => { if (!NEEDS_PAIR) render(); });
if (IN_APP) {
  // In the app each page is one tab. A link to another tab asks the app's bar to go there; a sheet or a story asks it
  // to step aside, so nothing of the app sits on top of them.
  const own = tab();
  document.addEventListener("click", e => {
    const a = e.target.closest?.('a[href^="#"]'), t = a?.getAttribute("href").slice(1).split("/")[0];
    if (a && TABS.includes(t) && t !== own && shell("tab", t)) e.preventDefault();
  });
  const cover = () => shell("chrome", $("#sheet").hidden && $("#story").hidden ? "clear" : "cover");
  for (const el of [$("#sheet"), $("#story")]) new MutationObserver(cover).observe(el, { attributes: true, attributeFilter: ["hidden"] });
  cover();
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
setInterval(() => { if (!document.hidden) refresh(); }, 30000);
if (NEEDS_PAIR) showPair(); else refresh(true);
