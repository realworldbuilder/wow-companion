// The Week tab: a retail character's level, season and week (the add-on's Progress.lua). It takes the Path tab's place
// when the chosen character is not on Forever. Loaded before app.js; uses its helpers at call time.
const DAY_MS = 86400000;
const pctOf = (have, need) => (need ? Math.max(0, Math.min(100, have / need * 100)) : 0);
const barHTML = (pct, cls = "") => `<div class="bar ${cls}"><i style="width:${pct.toFixed(1)}%"></i></div>`;
const fileIcon = (id, letter) => tileHTML("file", id, letter);

function untilText(sec) {
  const left = sec * 1000 - Date.now();
  if (left <= 0) return null;
  const d = Math.floor(left / DAY_MS), h = Math.floor(left % DAY_MS / 3600000);
  return d ? `${d}d ${h}h` : h ? `${h}h` : "under an hour";
}

// What to say when the picture is old: the add-on is off, or it simply has not saved for a while.
function freshNote(d) {
  if (window.COMPANION?.demo || window.COMPANION_DEMO) return "";                                  // nobody can save the demo again
  const taken = (d.model.progress?.at || d.model.meta.takenAt || 0) * 1000;
  const days = Math.floor((Date.now() - taken) / DAY_MS);
  const off = /^no Altstar\.lua/.test(state.sync?.lastError || "");
  if (!off && d.model.progress && days < 7) return "";
  const when = new Date(taken).toLocaleDateString("en-US", { month: "long", day: "numeric" });
  // an old save needs one line; only a missing one needs steps
  if (!off && d.model.progress) return `<p class="oldsave"><b>Saved ${esc(when)}.</b> Log in and type <b>/altstar save</b> to bring it up to date.</p>`;
  return `<div class="card notice"><h3>${off ? "altstar is not saving" : "Waiting for the new add-on"}</h3>
    <p>What you see is from ${esc(when)}.${off ? " The game has no altstar file, which usually means the add-on is switched off." : ""}</p>
    <ol>${off ? "<li>On the character screen, open <b>AddOns</b> and tick <b>altstar</b>.</li>" : ""}<li>Log in to ${esc(d.name)}.</li><li>Type <b>/altstar save</b>, or log out.</li></ol>
    ${d.model.progress ? "" : `<p class="muted small">After that this page also shows your level, Great Vault, keystones, raid bosses, renown, currencies, professions and quests.</p>`}</div>`;
}

function levelHTML(p, level) {
  if (!p.xpMax || !p.maxLevel || level >= p.maxLevel) return "";
  const pct = pctOf(p.xp, p.xpMax), rest = Math.min(100 - pct, pctOf(p.rested, p.xpMax)), left = p.maxLevel - level;
  return `<h2>Road to ${p.maxLevel}</h2><div class="card xp">
    <div class="xprow"><span>Level ${level}</span><span class="muted">${Math.floor(pct)}%</span><span>${level + 1}</span></div>
    <div class="xpbar"><i style="width:${pct}%"></i><i class="pay" style="width:${rest}%"></i></div>
    <p class="small muted" style="margin-top:9px"><b>${num(p.xpMax - p.xp)} xp</b> to level ${level + 1}, ${plural(left, "level")} to go.${p.rested ? ` <b>${num(p.rested)}</b> of it rested.` : ""}</p></div>`;
}

function vaultHTML(p, over) {
  if (!p.vault.length) return "";
  const row = r => {
    const next = r.slots.find(s => !s.done);
    const say = !next ? "All three slots open" : `${next.need - r.have} more for slot ${r.slots.indexOf(next) + 1}`;
    return `<div class="vrow"><div class="vhead"><b>${esc(r.title)}</b><span>${say}</span></div><div class="vslots">${r.slots.map(s =>
      `<div class="vslot ${s.done ? "done" : ""}"><span class="v">${s.done ? (s.ilvl || "✓") : `${s.have}<small>/${s.need}</small>`}</span><span class="k">${s.done ? (s.ilvl ? "item level" : "open") : "done"}</span>${s.done ? "" : barHTML(pctOf(s.have, s.need))}</div>`).join("")}</div></div>`;
  };
  const left = p.resetAt && untilText(p.resetAt);
  return `<h2>Great Vault<span class="aside">${over ? "last week" : left ? `resets in ${left}` : ""}</span></h2><div class="card vault">
    ${p.vaultReady ? `<p class="ready-line">A reward is waiting in the vault.</p>` : over && p.vault.some(r => r.slots.some(s => s.done)) ? `<p class="ready-line">You had slots open at the reset, so check the vault for a reward.</p>` : ""}${p.vault.map(row).join("")}</div>`;
}

function keysHTML(p, over) {
  const m = p.mplus;
  if (!m || (!m.key && !m.score && !m.maps.some(x => x.level))) return "";
  const time = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  return `<h2>Mythic+<span class="aside">${m.score ? `${num(m.score)} rating` : ""}</span></h2><div class="card">
    ${m.key && !over ? `<div class="keystone"><span class="lv">+${m.key.level}</span><div><b>${esc(m.key.name || "Keystone")}</b><span>your key this week</span></div></div>` : ""}
    ${m.maps.map(x => `<div class="row">${fileIcon(x.icon, x.name)}<div class="t"><div class="n">${esc(x.name)}</div><div class="d">${x.level ? `${x.seconds ? time(x.seconds) : ""}${x.limit && x.seconds ? ` of ${time(x.limit)}` : ""}${x.timed ? "" : " · over time"}` : "not run this season"}</div></div><span class="k ${x.level && x.timed ? "" : "off"}">${x.level ? `+${x.level}` : "–"}</span></div>`).join("")}</div>`;
}

function raidsHTML(p) {
  const live = p.lockouts.filter(l => !l.resetAt || l.resetAt * 1000 > Date.now());
  if (!live.length) return "";
  return `<h2>Saved this week</h2><div class="card">${live.map(l => `<div class="lock"><div class="vhead"><b>${esc(l.name)}</b><span>${esc(l.difficulty || "")} · ${l.killed || 0} of ${l.total || 0}</span></div>
    ${l.bosses.length ? `<div class="pips">${l.bosses.map(b => `<i class="${b.dead ? "dead" : ""}" title="${esc(b.name)}"></i>`).join("")}</div><p class="small muted">${l.bosses.some(b => !b.dead) ? `Left: ${l.bosses.filter(b => !b.dead).map(b => esc(b.name)).join(", ")}` : "Cleared"}</p>` : ""}</div>`).join("")}</div>`;
}

// the lowest item level worn: where the next upgrade counts most
const worn = gear => gear.filter(g => g.ilvl && g.slot !== "shirt" && g.slot !== "tabard");
function upgradeHTML(d) {
  const all = worn(d.model.gear);
  if (all.length < 4) return "";
  const low = Math.min(...all.map(g => g.ilvl)), slots = all.filter(g => g.ilvl === low), high = Math.max(...all.map(g => g.ilvl));
  if (low === high) return "";
  return `<h2>Upgrade first</h2><a class="card upgrade" href="#character"><div class="big">${low}</div><div class="t"><b>${slots.length === 1 ? `${esc(slots[0].slotName)} is your lowest piece` : `${slots.length} slots sit at item level ${low}`}</b>
    <span>${slots.length === 1 ? `${esc(slots[0].name)}. ` : `${[...new Set(slots.map(g => g.slotName))].map(esc).join(", ")}. `}Your best piece is ${high}.</span></div></a>`;
}

function renownHTML(p) {
  if (!p.renown.length) return "";
  return `<h2>Renown</h2><div class="card">${p.renown.map(r => `<div class="prof ${r.locked ? "locked" : ""}"><div class="top-line">${esc(r.name)}<span>${r.locked ? "locked" : `${r.level}${r.max ? ` / ${r.max}` : ""}`}</span></div>
    ${r.locked ? (r.how ? `<p class="small muted">${esc(r.how)}</p>` : "") : r.max && r.level >= r.max ? `<p class="small good">Complete</p>` : `${barHTML(pctOf(r.have, r.need))}<p class="small muted">${num(r.have)} of ${num(r.need)} to renown ${r.level + 1}</p>`}</div>`).join("")}</div>`;
}

function currencyHTML(p, over) {
  if (!p.currencies.length) return "";
  const row = c => {
    const cap = c.weekMax ? { have: over ? 0 : c.week || 0, need: c.weekMax, say: "this week" } : c.max ? { have: c.earned ?? c.have, need: c.max, say: c.earned != null ? "earned this season" : "held" } : null;
    return `<div class="row">${fileIcon(c.icon, c.name)}<div class="t"><div class="n">${esc(c.name)}</div>${cap ? `<div class="d">${num(cap.have)} of ${num(cap.need)} ${cap.say}</div>${barHTML(pctOf(cap.have, cap.need), "thin")}` : ""}</div><span class="k">${num(c.have)}</span></div>`;
  };
  // capped ones first, then the newest group as the game lists it; the rest fold
  const order = [...p.currencies].sort((a, b) => !!b.weekMax - !!a.weekMax || !!b.max - !!a.max);
  const top = order.slice(0, 6), rest = order.slice(6);
  return `<h2>Currencies<span class="aside">${p.money != null ? money(p.money) : ""}</span></h2><div class="card">${top.map(row).join("")}
    ${rest.length ? `<details class="fold"><summary>${rest.length} more</summary>${rest.map(row).join("")}</details>` : ""}
    ${p.currenciesHidden ? `<p class="small dim" style="margin-top:8px">Currencies you folded away in the game are left out.</p>` : ""}</div>`;
}

function questsHTML(p) {
  if (!p.quests.length) return "";
  const order = [...p.quests].sort((a, b) => !!b.done - !!a.done || !!b.campaign - !!a.campaign);
  const row = q => `<div class="quest"><div class="t"><div class="n">${esc(q.title)}</div><div class="d">${esc(q.zone || "")}</div>
    ${q.done ? "" : q.goals.map(g => `<div class="obj ${g.done ? "done" : ""}">${esc(g.text)}</div>`).join("")}</div>${q.done ? `<span class="flag ready">hand in</span>` : q.campaign ? `<span class="flag story-flag">campaign</span>` : ""}</div>`;
  const ready = order.filter(q => q.done).length;
  return `<h2>Quest log<span class="aside">${ready ? `${ready} ready` : `${p.questCount}`}</span></h2><div class="card">${order.slice(0, 6).map(row).join("")}
    ${order.length > 6 ? `<details class="fold"><summary>${order.length - 6} more</summary>${order.slice(6).map(row).join("")}</details>` : ""}</div>`;
}

const tradesHTML = p => (p.professions.length ? `<h2>Professions</h2><div class="card">${p.professions.map(x => profHTML({ ...x, name: x.tier || x.name })).join("")}</div>` : "");

function week(d) {
  const p = d.model.progress, c = d.model.character;
  const capped = p?.maxLevel && c.level >= p.maxLevel;
  const facts = [["Level", c.level], ["Item level", c.ilvl], p?.mplus?.score ? ["M+ rating", num(p.mplus.score)] : p?.money != null ? ["Gold", num(Math.floor(p.money / 10000))] : ["Mounts", c.mounts]];
  const place = p?.zone ? [p.subzone, p.zone].filter(Boolean).join(", ") : "";
  const top = heroHTML({ art: d.cutout, shot: d.backdrop, name: c.name, kicker: "Midnight", title: c.name, line: c.line, sub: [c.guild ? `<${c.guild}>` : "", place].filter(Boolean).join(" · "), facts });
  if (!p) return top + freshNote(d) + upgradeHTML(d);
  const over = !!p.resetAt && p.resetAt * 1000 < Date.now();   // the weekly reset has passed since this was saved
  const ends = vaultHTML(p, over) + keysHTML(p, over) + raidsHTML(p);
  return top + freshNote(d) + (capped
    ? ends + upgradeHTML(d) + renownHTML(p) + currencyHTML(p, over) + questsHTML(p) + tradesHTML(p)
    : levelHTML(p, c.level) + questsHTML(p) + upgradeHTML(d) + renownHTML(p) + currencyHTML(p, over) + tradesHTML(p) + ends);
}
