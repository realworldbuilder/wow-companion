window.COMPANION_DEMO = true;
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
const state = { list: [], key: sessionStorage.getItem("companion.key") || null, data: null, layer: null, tab: null, sync: null, busy: false };

function tab() { const t = location.hash.replace("#", "").split("/")[0]; return TABS.includes(t) ? t : HOME; }
function toast(msg) { const t = document.createElement("div"); t.className = "toast"; t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), 1600); }
function ago(ms) { if (!ms) return "never"; const s = Math.max(0, (Date.now() - ms) / 1000); if (s < 60) return "just now"; if (s < 3600) return `${Math.floor(s / 60)} min ago`; if (s < 86400) return `${Math.floor(s / 3600)} h ago`; return `${Math.floor(s / 86400)} d ago`; }
function iconUrl(kind, id) { return id ? `icon/${kind}/${id}.png` : null; }
function tileHTML(kind, id, letter, cls = "") {
  const url = iconUrl(kind, id);
  const fallback = `<span class="letter">${esc((letter || "?").slice(0, 1))}</span>`;
  return `<span class="tile ${cls}">${url ? `<img src="${url}" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{textContent:${JSON.stringify((letter || "?").slice(0, 1))}}))">` : fallback}</span>`;
}
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); toast("Copied"); return; } catch { /* http or no gesture */ }
  const ta = document.createElement("textarea"); ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0"; document.body.appendChild(ta); ta.focus(); ta.select();
  try { document.execCommand("copy"); toast("Copied"); } catch { toast("Long-press the code to copy"); }
  ta.remove();
}

// --- data ---------------------------------------------------------------------------------------------------
async function loadList() {
  const res = await fetch("api/characters", { cache: "no-store" });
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
  const res = await fetch(`api/character/${encodeURIComponent(state.key)}`, { cache: "no-store" });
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
function renderWho() {
  const b = $("#who");
  if (state.list.length < 2) { b.hidden = true; return; }
  const me = state.list.find(c => c.key === state.key);
  b.hidden = false; b.textContent = me ? `${me.name} ▾` : "Choose";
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

const goldOf = c => c == null ? "" : `${Math.floor(c / 10000)}g ${Math.floor(c / 100) % 100}s`;
function foreverBlock(f) {
  if (!f) return "";
  const pct = f.xpMax ? Math.min(100, Math.round(f.xp / f.xpMax * 100)) : 0;
  const day = f.day;
  return `
  <div class="card">
    ${f.xpMax ? `<div class="row"><div class="t"><div class="n">${(f.xp || 0).toLocaleString()} / ${f.xpMax.toLocaleString()} xp</div><div class="d">${pct}% of the way to the next level · ${(f.xpMax - f.xp).toLocaleString()} to go</div></div></div>
    <div style="height:8px;border-radius:4px;background:#ffffff14;margin:2px 0 10px"><div style="height:8px;border-radius:4px;width:${pct}%;background:var(--class)"></div></div>` : ""}
    ${f.zone ? `<div class="row"><div class="t"><div class="n">${esc(f.subzone ? f.subzone + ", " : "")}${esc(f.zone)}</div><div class="d">where he stood at the last save${f.hearth ? ` · hearth: ${esc(f.hearth)}` : ""}</div></div></div>` : ""}
    ${f.plan ? `<div class="row"><div class="t"><div class="n">${esc(f.plan.title)}</div><div class="d">the path for the next session · <a href="#path">open the Path</a></div></div></div>` : ""}
  </div>
  ${day ? `<h2>Today</h2><div class="stats">${[["xp", "XP"], ["kills", "Kills"], ["turnedIn", "Quests"], ["deaths", "Deaths"]].filter(([k]) => day[k] != null).map(([k, l]) => `<div class="stat"><div class="v">${Number(day[k]).toLocaleString()}</div><div class="k">${l}</div></div>`).join("")}${day.seconds ? `<div class="stat"><div class="v">${Math.round(day.seconds / 60)}m</div><div class="k">Played</div></div>` : ""}</div>` : ""}
  ${f.professions?.length ? `<h2>Professions</h2><div class="card">${f.professions.map(p => `<div class="row"><div class="t"><div class="n">${esc(p.name)}</div><div class="d">${p.rank} / ${p.max}</div></div></div>`).join("")}</div>` : ""}`;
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
  return `
  <div class="hero"><div class="initial">${esc(c.name[0])}</div>${hero ? `<img src="${esc(hero)}" alt="" onerror="this.remove()">` : ""}
    <div class="name"><h1>${esc(c.name)}</h1><div class="line">${esc(c.title ? c.title + " · " : "")}${esc(c.line)}</div><div class="sub">${esc(c.realm)}${c.faction ? " · " + esc(c.faction) : ""}${c.guild ? " · <" + esc(c.guild) + ">" : ""}</div></div>
  </div>
  <div class="pills">
    ${c.ilvl ? `<span class="pill">ilvl <b>${c.ilvl}</b></span>` : ""}
    ${c.hero ? `<span class="pill">${esc(c.hero)}</span>` : ""}
    ${c.mounts ? `<span class="pill"><b>${c.mounts}</b> mounts</span>` : ""}
    ${c.achievementPoints ? `<span class="pill"><b>${c.achievementPoints}</b> points</span>` : ""}
    ${f?.money != null ? `<span class="pill"><b>${goldOf(f.money)}</b></span>` : ""}
    <span class="pill">snapshot <b>${m.meta.takenAt ? ago(m.meta.takenAt * 1000) : "?"}</b></span>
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
  return `
  <h2>Loadouts</h2>
  ${loadouts.length ? Object.entries(bySpec).map(([spec, ls]) => `<div class="card"><h3>${esc(spec)}</h3>${ls.map(l => `
    <div class="row"><div class="t"><div class="n">${esc(l.name)} ${l.active ? '<span class="rank" style="color:var(--uncommon)">active</span>' : ""}</div><div class="d">${l.importString ? "Import string ready" : "Open this spec once in game to capture it"}</div></div>
      ${l.importString ? `<button class="btn" data-copy="${esc(l.importString)}">Copy</button>` : ""}</div>`).join("")}</div>`).join("")
    : `<div class="card"><div class="row"><div class="t"><div class="n">${esc(d.model.character.spec || "Current spec")} ${t.loadout ? "· " + esc(t.loadout) : ""}</div><div class="d">${t.importString ? "Import string ready. Every spec's saved loadouts appear once the Companion addon is on." : "No import string yet."}</div></div>
      ${t.importString ? `<button class="btn" data-copy="${esc(t.importString)}">Copy</button>` : ""}</div>
      ${t.calcUrl ? `<div class="actions"><a class="btn" href="${esc(t.calcUrl)}" target="_blank" rel="noopener">Open in Wowhead</a></div>` : ""}</div>`}
  ${groups.map(([kind, title]) => {
    const nodes = t.nodes.filter(n => n.kind === kind);
    if (!nodes.length) return "";
    return `<h2>${esc(title)}</h2><div class="card">${nodes.map(n => `
      <div class="row toggle">${tileHTML("spell", n.spellId, n.name)}<div class="t"><div class="n">${esc(n.name)} ${n.maxRank > 1 ? `<span class="rank">${n.rank}/${n.maxRank}</span>` : ""}</div><div class="d short">${esc((n.desc || "").split("\n")[0].slice(0, 90))}${(n.desc || "").length > 90 ? "…" : ""}</div><div class="d full">${esc(n.desc)}</div></div></div>`).join("")}</div>`;
  }).join("")}`;
}

function keys(d) {
  const kb = d.model.keyboard, acts = d.model.actions;
  if (d.game === "forever" && !Object.keys(acts).length) return foreverEmpty("Keys", "action bars and keybinds");
  if (!kb.layers.length) return `<div class="empty-state"><div class="display">No bars yet</div></div>`;
  if (!kb.layers.find(l => l.id === state.layer)) state.layer = kb.layers[0].id;
  const layer = kb.layers.find(l => l.id === state.layer);
  const keyTile = k => {
    const hit = layer.keys[k];
    const a = hit && acts[hit.action];
    const move = !hit && !layer.mod && kb.move[k];
    const url = a ? (a.spellId ? iconUrl("spell", a.spellId) : a.mountSpell ? iconUrl("spell", a.mountSpell) : a.itemId ? iconUrl("item", a.itemId) : null) : null;
    return `<button class="key ${a ? "bound" : ""} ${move ? "move" : ""}" ${a ? `data-action="${esc(hit.action)}" data-binding="${esc(hit.binding)}"` : ""} aria-label="${esc(k)}">
      <span class="cap">${esc(k.length > 2 ? k.slice(0, 3) : k)}</span>${url ? `<img src="${url}" alt="" loading="lazy">` : a ? `<span class="letter">${esc(a.name[0])}</span>` : move ? `<span class="letter" style="font-size:11px">${esc(kb.move[k])}</span>` : ""}</button>`;
  };
  return `
  <div class="chips">${kb.layers.map(l => `<button class="chip ${l.id === layer.id ? "on" : ""}" data-layer="${esc(l.id)}">${esc(l.label)}</button>`).join("")}</div>
  <div class="card"><div class="kbd">${kb.rows.map(r => `<div class="krow">${r.map(keyTile).join("")}</div>`).join("")}</div>
  <div class="legend">${layer.mod ? `Hold <b>${esc(layer.mod.replace(/-$/, ""))}</b> with each key.` : `${esc(layer.label)}: tap a key to see the spell.`}</div></div>
  ${kb.other.length ? `<h2>Other bindings</h2><div class="card">${kb.other.map(o => { const a = acts[o.action]; return `<div class="row"><div class="t"><div class="n">${esc(a?.name || o.action)}</div></div><span class="k" style="font-size:14px">${esc(o.binding)}</span></div>`; }).join("")}</div>` : ""}`;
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
  const chapter = latest && d.chapters?.[latest.day];
  const entry = e => {
    if (e.kind === "chat") return `<div class="entry"><div class="when">${esc(e.time)}</div><div class="what"><div class="speech ${e.self ? "self" : ""} ${e.channel === "emote" ? "emote" : ""}"><span class="who">${esc(e.speaker || "")}${e.channel && e.channel !== "say" ? ` · ${esc(e.channel)}` : ""}</span>${esc(e.title)}</div></div></div>`;
    return `<div class="entry ${e.quote ? "quote" : ""} ${e.source === "phone" ? "phone" : ""}"><div class="when">${esc(e.time)}</div><div class="what">
      <div class="title"><span class="glyph">${GLYPH[e.kind] || "•"}</span>${esc(e.title)}</div>
      ${e.text ? `<div class="text">${esc(e.text)}</div>` : ""}
      ${e.zone || e.level ? `<div class="meta">${esc(e.zone || "")}${e.level ? ` · level ${e.level}` : ""}</div>` : ""}
      ${e.shot ? `<img src="${esc(e.shot)}" alt="" loading="lazy">` : ""}</div></div>`;
  };
  return `
  <div class="card compose"><h3 style="margin-top:0">A note for the journal</h3><textarea id="note" placeholder="What happened, what you'd remember…"></textarea><div class="actions"><button class="btn gold" id="savenote">Save note</button></div></div>
  <div class="card"><h3 style="margin-top:0">${latest ? esc(latest.day) : "Tonight"}'s chapter</h3>
    <div class="chapter ${chapter ? "" : "empty"}" id="chapter">${chapter ? esc(chapter.text) : "Nothing written yet. The chapter is drawn from the newest day in the journal, chat included."}</div>
    <div class="actions"><button class="btn ${chapter ? "" : "gold"}" id="writechapter" ${latest ? "" : "disabled"}>${chapter ? "Write it again" : "Write the chapter"}</button></div></div>
  ${days.length ? days.map(day => `<div class="day"><h3>${esc(day.day)}</h3>${day.entries.map(entry).join("")}</div>`).join("") : `<div class="empty-state"><p>The journal fills itself: levels, zones, bosses, deaths, mounts, your /companion notes and, with RP on, what you say aloud.</p></div>`}`;
}

// --- wiring -----------------------------------------------------------------------------------------------
function wire(v) {
  v.querySelectorAll("[data-copy]").forEach(b => b.addEventListener("click", () => copyText(b.dataset.copy)));
  v.querySelectorAll(".row.toggle").forEach(r => r.addEventListener("click", () => r.classList.toggle("open")));
  v.querySelectorAll("[data-layer]").forEach(b => b.addEventListener("click", () => { state.layer = b.dataset.layer; render(); }));
  v.querySelectorAll(".key[data-action]").forEach(k => k.addEventListener("click", () => sheet(k.dataset.action, k.dataset.binding)));
  const save = $("#savenote", v);
  if (save) save.addEventListener("click", async () => {
    const text = $("#note", v).value.trim();
    if (!text) return toast("Write something first");
    if (window.COMPANION_DEMO) return toast("This is the demo. Install it to keep notes.");
    save.disabled = true;
    const res = await fetch("api/notes", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: state.key, text }) });
    save.disabled = false;
    if (res.ok) { toast("Noted"); await loadCharacter(); render(); } else toast("Could not save");
  });
  const write = $("#writechapter", v);
  if (write) write.addEventListener("click", async () => {
    if (window.COMPANION_DEMO) return toast("This is the demo. Installed, Claude writes the chapter.");
    write.disabled = true; write.textContent = "Writing…";
    const res = await fetch("api/chapter", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: state.key, force: true }) });
    const out = await res.json().catch(() => ({}));
    if (res.ok) { await loadCharacter(); render(); } else { write.disabled = false; write.textContent = "Try again"; toast(out.error || "Could not write"); }
  });
}
function sheet(actionId, binding) {
  const a = state.data.model.actions[actionId];
  if (!a) return;
  const url = a.spellId ? iconUrl("spell", a.spellId) : a.mountSpell ? iconUrl("spell", a.mountSpell) : a.itemId ? iconUrl("item", a.itemId) : null;
  $("#sheetcard").innerHTML = `<div class="head"><span class="tile">${url ? `<img src="${url}" alt="">` : esc(a.name[0])}</span><div><div class="n" style="font-weight:600;font-size:17px">${esc(a.name)}</div><div class="muted small">${esc(binding)}${a.keys.length > 1 ? ` · also ${a.keys.filter(k => k !== binding).map(esc).join(", ")}` : ""}</div></div></div>
    ${a.tip ? `<div style="margin-top:10px;color:var(--gold)">${esc(a.tip)}</div>` : ""}
    <div class="desc">${esc(a.desc || a.body || "")}</div>`;
  $("#sheet").hidden = false;
}
$("#sheet").addEventListener("click", e => { if (e.target === e.currentTarget) e.currentTarget.hidden = true; });
window.addEventListener("hashchange", render);
document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
setInterval(() => { if (!document.hidden) refresh(); }, 30000);
refresh(true);
