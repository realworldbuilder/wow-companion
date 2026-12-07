// The Path tab: what the Forever character does next, for reading away from the game. Data comes from /api/forever
// (lib/forever.mjs → tools/forever.py). Read-only: the game owns the ticks. Loaded before app.js; uses its $, esc,
// toast and state at call time.
const CLASS_COLORS = { WARRIOR: "#c69b6d", PALADIN: "#f48cba", HUNTER: "#aad372", ROGUE: "#fff468", PRIEST: "#ffffff", SHAMAN: "#0070dd", MAGE: "#3fc7eb", WARLOCK: "#8788ee", DRUID: "#ff7c0a" };
const VERB = { accept: "Pick up", complete: "Do", turnin: "Hand in", go: "Travel", fly: "Fly", hearth: "Hearth", train: "Train", dungeon: "Dungeon", grind: "Grind", buy: "Buy", level: "Level", skill: "Skill", note: "Note" };
const MARKS = { here: "you are here", now: "your level", soon: "soon", ending: "nearly outgrown" };
const FOREVER_KEEP = "companion.forever";
const pathState = { payload: null, key: localStorage.getItem("companion.fkey") || null, shown: null, offline: false, timer: null };

const num = n => Number(n || 0).toLocaleString("en-US");
function clock(ms) {
  if (!ms) return "?";
  const d = new Date(ms), now = new Date();
  const t = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }).toLowerCase();
  if (d.toDateString() === now.toDateString()) return t;
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return `${t} yesterday`;
  return `${t} on ${d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}`;
}
function money(c) {
  if (c == null) return null;
  const g = Math.floor(c / 10000), s = Math.floor(c / 100) % 100;
  return g ? `${num(g)}g ${s}s` : `${s}s ${c % 100}c`;
}
function dayName(key) {
  const d = new Date(`${key}T12:00:00`);
  if (isNaN(d)) return key;
  return d.toDateString() === new Date().toDateString() ? "Today so far" : d.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
}
function played(sec) { const h = Math.floor(sec / 3600), m = Math.round((sec % 3600) / 60); return h ? `${h}h ${m}m` : `${m}m`; }

function foreverCharacter() {
  const list = pathState.payload?.characters || [];
  return list.find(c => c.key === pathState.key) || list[0] || null;
}

async function loadForever() {
  try {
    const res = await fetch("/api/forever", { cache: "no-store" });
    if (!res.ok) throw new Error(res.status);
    pathState.payload = await res.json();
    pathState.offline = false;
    try { localStorage.setItem(FOREVER_KEEP, JSON.stringify(pathState.payload)); } catch { /* full or private */ }
  } catch {
    // away from the tailnet: read the copy this phone kept
    pathState.offline = true;
    if (!pathState.payload) { try { pathState.payload = JSON.parse(localStorage.getItem(FOREVER_KEEP)); } catch { /* none */ } }
  }
  clearTimeout(pathState.timer);
  if (pathState.payload?.job?.running) pathState.timer = setTimeout(async () => { await loadForever(); if (state.tab === "path") renderPath(false); }, 4000);
  return pathState.payload;
}

function pathHeader() {
  const p = pathState.payload, c = foreverCharacter(), el = $("#sync"), who = $("#who");
  const list = p?.characters || [];
  who.hidden = list.length < 2;
  if (list.length > 1) {
    who.textContent = `${c.name} ▾`;
    who.onclick = () => {
      const i = list.findIndex(x => x.key === c.key);
      pathState.key = list[(i + 1) % list.length].key;
      localStorage.setItem("companion.fkey", pathState.key);
      renderPath(true);
    };
  }
  if (c) document.documentElement.style.setProperty("--class", CLASS_COLORS[c.classFile] || "#ffd100");
  const s = p?.sync;
  el.className = "sync " + (pathState.offline ? "bad" : s?.macReachable === false ? "" : "ok");
  $("#synctext").textContent = pathState.offline ? "saved copy" : c ? `saved ${clock(c.savedAt * 1000)}` : "no save yet";
  el.onclick = () => toast(pathState.offline ? "The mini is out of reach; this is the copy your phone kept." : s?.macReachable === false ? "MacBook asleep. This is the last save the mini copied." : "The game saves at logout and /reload.");
}

function taskMeta(t) {
  const bits = [];
  if (t.at) bits.push(esc(t.at));
  if (t.x != null && t.y != null) bits.push(`${t.x}, ${t.y}${t.zone && t.do === "go" ? ` in ${esc(t.zone)}` : ""}`);
  if (t.quest?.xp && (t.do === "turnin" || t.do === "complete")) bits.push(`${num(t.quest.xp)} xp`);
  if (t.do === "skill" && t.skill) bits.push(`${esc(t.skill)} ${t.rank}`);
  return bits.join(" · ");
}

function taskHTML(t) {
  const flags = [];
  if (!t.done && t.do === "turnin") flags.push(t.ready ? `<span class="flag ready">ready</span>` : t.quest?.inLog ? `<span class="flag">not finished</span>` : "");
  if (!t.done && t.quest && !t.quest.inLog && !t.quest.later && t.do !== "accept") flags.push(`<span class="flag warn">not in your log</span>`);
  if (t.quest?.group > 1) flags.push(`<span class="flag warn">group of ${t.quest.group}</span>`);
  const meta = taskMeta(t);
  const objs = (t.objectives || []).filter(o => o.text);
  const how = t.how || [];
  return `<li class="task ${t.done ? "done" : ""}">
    <span class="tick">${t.done ? "✓" : ""}</span>
    <div class="t">
      <div class="n">${esc(t.text)}</div>
      <div class="meta"><span class="verb v-${esc(t.do)}">${VERB[t.do] || esc(t.do)}</span>${meta ? ` ${meta}` : ""} ${flags.join(" ")}</div>
      ${objs.length > 1 || (objs.length === 1 && !t.done) ? `<div class="objs">${objs.map(o => `<div class="obj ${o.done ? "done" : ""}">${esc(o.text)}</div>`).join("")}</div>` : ""}
      ${how.map(h => `<div class="how ${h.warn ? "warn" : ""} ${h.more?.length ? "has-more" : ""}"><b>${esc(h.name)}</b> ${esc(h.text)}${h.more?.length ? `<div class="more">${h.more.map(m => `<div>${esc(m)}</div>`).join("")}</div>` : ""}</div>`).join("")}
    </div></li>`;
}

function stepHTML(s, i) {
  const all = s.total > 0 && s.done === s.total;
  const sub = [s.zone && s.zone !== s.title ? esc(s.zone) : "", s.levels ? `level ${esc(s.levels)}` : "", s.done ? `${s.done} of ${s.total} done` : `${s.total} tasks`].filter(Boolean).join(" · ");
  return `<details class="pstep ${all ? "alldone" : ""}" ${all ? "" : "open"}>
    <summary><span class="num">${all ? "✓" : i + 1}</span><div class="h"><h2>${esc(s.title)}</h2><div class="small muted">${sub}</div></div></summary>
    ${s.note ? `<p class="note">${esc(s.note)}</p>` : ""}
    <ol class="tasks">${s.tasks.map(taskHTML).join("")}</ol>
  </details>`;
}

function pathHTML() {
  const p = pathState.payload, c = foreverCharacter();
  if (!c) return `<div class="empty-state"><div class="display">No path yet</div><p>Log in to Forever with the Forever Guide add-on on, then log out or /reload. The mini copies the save within 15 seconds.</p>${p?.sync?.lastError ? `<p class="small dim">${esc(p.sync.lastError)}</p>` : ""}</div>`;
  const plan = c.plan, s = p.sync || {}, job = p.job || {};
  const toLevel = (c.xpMax || 0) - (c.xp || 0);
  const pct = c.xpMax ? Math.round(c.xp / c.xpMax * 100) : 0;
  const payPct = plan && c.xpMax ? Math.min(100 - pct, Math.round(plan.pays / c.xpMax * 100)) : 0;
  const where = [c.subzone, c.zone].filter(Boolean).map(esc).join(", ");
  const saved = clock(c.savedAt * 1000);
  let status = "";
  if (plan) {
    const made = plan.made ? clock(new Date(plan.made).getTime()) : null;
    status = plan.which === "waiting" ? `New path${made ? `, written ${made}` : ""}. It loads at your next login or /reload.`
      : plan.by === "forever-guide" ? "The guide's own path, built in game, no AI."
      : `The path you are on${made ? `, written ${made}` : ""}.`;
  }
  const live = s.gameRunning ? `You are still in game. This is your ${saved} save; it catches up when you log out or /reload.` : `From your ${saved} save${where ? `, standing in ${where}` : ""}.${c.mended ? ` The game wrote an empty character and quest log as you quit, so xp, gold, position and quest progress are from your ${clock(c.mended.from * 1000)} save, with xp and hand-ins brought up to date.${c.mended.new ? ` ${c.mended.new} quests picked up after that show no detail.` : ""}` : c.torn ? " The game wrote an empty level and xp as you quit; log in and /reload once to put that right." : ""}`;
  const other = c.otherQuests || [];
  const ready = other.filter(q => q.complete);
  const zones = c.zones || [], dungeons = c.dungeons || [];
  const d = c.day;
  return `
  <div class="phead">
    <div class="eyebrow">Next session · ${esc(c.displayName || c.name)} · level ${c.level} ${esc(c.class || "")}</div>
    <h1>${esc(plan?.title || "No path written yet")}</h1>
    ${plan?.summary ? `<p class="lede">${esc(plan.summary)}</p>` : ""}
    <div class="pstatus">${status ? `<div>${status}</div>` : ""}<div class="dim">${live}</div></div>
  </div>

  <div class="card xp">
    <div class="xprow"><span>Level ${c.level}</span><span class="muted">${pct}%</span><span>${c.level + 1}</span></div>
    <div class="xpbar"><i style="width:${pct}%"></i><i class="pay" style="width:${payPct}%"></i></div>
    <div class="small muted" style="margin-top:8px"><b>${num(toLevel)} xp</b> to level ${c.level + 1}.${plan && plan.pays ? ` The hand-ins left on this path pay <b>${num(plan.pays)}</b>${plan.paysUnknown ? `, plus ${plan.paysUnknown} with no number recorded` : ""}. Kills come on top.` : ""}</div>
    <div class="pills">
      ${c.rested ? `<span class="pill">rested <b>${num(c.rested)} xp</b></span>` : ""}
      ${c.money != null ? `<span class="pill"><b>${money(c.money)}</b></span>` : ""}
      ${c.hearth ? `<span class="pill">hearth <b>${esc(c.hearth)}</b></span>` : ""}
      <span class="pill">quest log <b>${c.logCount}</b></span>
    </div>
  </div>

  ${plan ? `<div class="pprog"><div class="bar"><i style="width:${plan.total ? plan.done / plan.total * 100 : 0}%"></i></div><span>${plan.done} of ${plan.total} done</span></div>
  ${plan.steps.map(stepHTML).join("")}` : `<div class="card"><p class="muted">No path for ${esc(c.name)} yet. Write one below, or type <b>/fg plan</b> in game.</p></div>`}

  ${plan?.tips?.length ? `<h2>Keep in mind</h2><div class="card tips">${plan.tips.map(t => `<p>${esc(t)}</p>`).join("")}</div>` : ""}

  ${plan?.professions?.length || c.professions?.length ? `<h2>Professions</h2><div class="card">
    <div class="pills" style="margin:0 0 4px">${(c.professions || []).map(x => `<span class="pill">${esc(x.name)} <b>${x.rank}</b>/${x.max}</span>`).join("")}</div>
    ${(plan?.professions || []).map(e => `<h3>${esc(e.name)}${e.to ? ` ${e.from ? `${e.from} to ` : "to "}${e.to}` : ""}</h3>${e.note ? `<p class="note">${esc(e.note)}</p>` : ""}<ol class="tasks">${e.tasks.map(taskHTML).join("")}</ol>`).join("")}
  </div>` : ""}

  ${other.length ? `<details class="pmore"><summary><h2>Also in your log</h2><span class="small muted">${other.length} not on this path${ready.length ? `, ${ready.length} ready to hand in` : ""}</span></summary>
    <div class="card">${other.map(q => `<div class="row"><div class="t"><div class="n">${esc(q.title || `Quest ${q.id}`)}</div><div class="d">${[q.header, q.level ? `level ${q.level}` : "", q.xp ? `${num(q.xp)} xp` : "", q.group > 1 ? `group of ${q.group}` : ""].filter(Boolean).map(esc).join(" · ")}</div></div>${q.complete ? `<span class="flag ready">ready</span>` : ""}</div>`).join("")}</div></details>` : ""}

  ${zones.length || dungeons.length ? `<h2>Further ahead</h2><div class="card">
    ${zones.map(z => `<div class="row"><div class="t"><div class="n">${esc(z.name)}</div><div class="d">level ${z.lo} to ${z.hi}${z.continent ? ` · ${esc(z.continent)}` : ""}</div></div><span class="flag ${z.here ? "ready" : z.mark === "soon" ? "soon" : ""}">${z.here ? MARKS.here : MARKS[z.mark] || esc(z.mark)}</span></div>`).join("")}
    ${dungeons.length ? `<h3>Dungeons in reach</h3>${dungeons.map(x => `<div class="row"><div class="t"><div class="n">${esc(x.name)}</div><div class="d">level ${x.lo} to ${x.hi}${x.zone ? ` · ${esc(x.zone)}` : ""}${x.minutes ? ` · about ${Math.round(x.minutes)} min` : ""}</div></div>${x.new ? `<span class="flag soon">new in Forever</span>` : ""}</div>`).join("")}` : ""}
  </div>` : ""}

  ${d ? `<h2>${esc(dayName(d.day))}</h2><div class="stats">
    <div class="stat"><div class="v">${played(d.seconds)}</div><div class="k">played</div></div>
    <div class="stat"><div class="v">${num(d.xp)}</div><div class="k">xp</div></div>
    <div class="stat"><div class="v">${num(d.turnedIn)}</div><div class="k">quests</div></div>
    <div class="stat"><div class="v">${num(d.kills)}</div><div class="k">kills</div></div>
  </div>` : ""}

  <div class="card fresh">
    <h3 style="margin-top:0">Write a fresh path</h3>
    <p class="small muted">${job.running ? (job.auto ? "You quit the game, so a fresh path is being written from where you stopped. About a minute." : "Writing it now from your newest save. About a minute.") : `${p.auto?.on ? "One is written by itself each time you quit the game. Press this for another: it" : "It"} plans from your newest save (${saved}), the same as New path in game, takes about a minute and is waiting in game at your next login.${s.gameRunning ? " You are still in game, so it would plan from where you were at that save." : ""}`}</p>
    ${job.ok === false && !job.running ? `<p class="small" style="color:#ff8a7a">Last try failed: ${esc(job.message || "no reason given")}</p>` : ""}
    <div class="actions"><button class="btn gold" id="freshpath" ${job.running || pathState.offline ? "disabled" : ""}>${job.running ? "Writing…" : "Write a fresh path"}</button></div>
  </div>
  <p class="small dim foot">Drop counts are sightings from forever.warcraftdb.com, not promises. Ticks are the game's; this page only reads.</p>`;
}

function renderPath(top) {
  const v = $("#view");
  pathHeader();
  const html = pathHTML();
  if (!top && html === pathState.shown) return;
  // keep what the reader opened or closed across a refresh
  const open = [...v.querySelectorAll("details.pstep, details.pmore")].map(d => d.open);
  const y = window.scrollY;
  pathState.shown = html;
  v.innerHTML = html;
  if (!top && open.length) v.querySelectorAll("details.pstep, details.pmore").forEach((d, i) => { if (open[i] != null) d.open = open[i]; });
  v.querySelectorAll(".how.has-more").forEach(h => h.addEventListener("click", () => h.classList.toggle("open")));
  const fresh = $("#freshpath", v);
  if (fresh) fresh.addEventListener("click", async () => {
    const c = foreverCharacter();
    if (!confirm(`Write a new path for ${c.name}? It replaces the one waiting in game.`)) return;
    fresh.disabled = true; fresh.textContent = "Writing…";
    try {
      const res = await fetch("/api/forever/plan", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: c.key }) });
      const out = await res.json();
      if (!res.ok) toast(out.error || "Could not start");
    } catch { toast("Mini unreachable"); }
    await loadForever(); renderPath(false);
  });
  window.scrollTo(0, top ? 0 : y);
}
