// The circles across the top are stories: each character's latest news (lib/moments.mjs). A gold ring means something
// you have not seen. Tap a face for the slides; tap the right or left side to move, swipe for the next character, hold
// to pause, pull down to close. Loaded before app.js, whose helpers ($, esc, ago, choose) it uses once running.
const SEEN_KEY = "companion.seen";
const KICKER = { level: "Level up", boss: "Boss kills", loot: "Loot", achievement: "Achievement", death: "Deaths", quest: "Quests", zone: "New ground", dungeon: "Dungeon", photo: "On the road", group: "Company", climb: "Levelling", tally: "The day in numbers", route: "The road", foes: "Deaths", learned: "New spells", next: "Up next" };
const seen = (() => { try { return JSON.parse(localStorage.getItem(SEEN_KEY)) || {}; } catch { return {}; } })();
const isNew = c => (c.moments?.slides || []).some(s => !(seen[c.key] || []).includes(s.id));
function markSeen(c, id) {
  const now = new Set(c.moments.slides.map(s => s.id));                 // old slides drop out of the record with the story
  seen[c.key] = [...new Set([...(seen[c.key] || []).filter(x => now.has(x)), id])];
  try { localStorage.setItem(SEEN_KEY, JSON.stringify(seen)); } catch { /* private mode */ }
}
// "27 min ago" for a game event; a chapter only knows its day
function whenOf(m) {
  if (m.t && Date.now() - m.t * 1000 < 12 * 3600e3) return ago(m.t * 1000);
  if (!m.t && !m.day) return "";
  const d = m.t ? new Date(m.t * 1000) : new Date(m.day + "T12:00:00"), today = new Date(); today.setHours(12, 0, 0, 0); d.setHours(12, 0, 0, 0);
  const n = Math.round((today - d) / 86400000);
  return n <= 0 ? "today" : n === 1 ? "yesterday" : `${n} d ago`;
}

// a clip plays in its slide, except in an iPhone app from before clips, which would open it full screen: there its still shows
const PLAYS = !new URLSearchParams(location.search).get("app") || new URLSearchParams(location.search).has("inline");
const badClips = new Set();                                             // would not load: the slide falls back to its picture
const stillOf = clip => clip.replace(/\.mp4$/, ".jpg");
const story = { open: false, list: [], who: 0, at: 0, from: null, raf: 0, spent: 0, last: 0, held: false };
function openStories(key) {
  story.list = state.list.filter(c => c.moments?.slides?.length);
  story.who = story.list.findIndex(c => c.key === key);
  if (story.who < 0) return choose(key);
  story.from = key; story.open = true; story.held = false;
  document.documentElement.classList.add("in-story");
  $("#story").hidden = false;
  startWho();
  $("#story .st-x").focus({ preventScroll: true });
}
function closeStories(pick = true) {
  if (!story.open) return;
  story.open = false; cancelAnimationFrame(story.raf);
  $("#story").hidden = true; $("#story").innerHTML = "";
  document.documentElement.classList.remove("in-story");
  $("#cast").dataset.sig = ""; renderCast();                            // the ring goes quiet
  const now = tab() === "path" && onForever() ? pathState.key || state.key : state.key;
  if (pick && story.from !== now) choose(story.from);                   // the face you tapped is who the app shows
}
function startWho() {
  const c = story.list[story.who], first = c.moments.slides.findIndex(s => !(seen[c.key] || []).includes(s.id));
  story.at = Math.max(0, first);
  drawSlide();
}
function step(n) {
  const slides = story.list[story.who].moments.slides, to = story.at + n;
  if (to >= slides.length) return stepWho(1);
  if (to < 0) { if (story.who > 0) { story.who--; story.at = story.list[story.who].moments.slides.length - 1; } return drawSlide(); }
  story.at = to; drawSlide();
}
function stepWho(n) {
  const to = story.who + n;
  if (to >= story.list.length) return closeStories();
  if (to < 0) return drawSlide();
  story.who = to; startWho();
}
function drawSlide() {
  cancelAnimationFrame(story.raf);
  const c = story.list[story.who], slides = c.moments.slides, m = slides[story.at];
  markSeen(c, m.id);
  // nobody drawn yet: the day's own screenshot stands in for them, else their initial
  // (a slide from before `look` keeps the old picture: the day's screenshot, out of focus)
  const scene = !!SCENES[m.look], day = !scene && !c.cutout && [m.bg, c.backdrop].find(x => x?.startsWith("/shots/")), clip = m.clip && !badClips.has(m.clip) ? m.clip : null, shot = clip ? stillOf(clip) : m.shot || day || null;
  const bg = shot || m.bg || (m.look ? null : c.backdrop), kick = m.kind === "chapter" ? (m.no ? `Chapter ${m.no}` : "The story so far") : KICKER[m.kind] || "";
  const button = m.kind === "chapter" ? "Read the chapter" : m.kind === "next" && PATH_ON ? "Open the path" : "";
  const el = $("#story");
  el.className = `st k-${m.kind} ${shot ? "has-shot" : ""} ${clip ? "has-clip" : ""} ${scene ? `has-scene ${TOP.has(m.look) ? "words-top" : ""}` : ""} ${m.look === "art" && !shot ? `pose-${m.kind === "death" ? "fallen" : m.pose || 0}` : ""} ${m.title.length > 44 ? "long" : ""}`;
  el.style.setProperty("--glow", glowOf(m));
  el.innerHTML = `<div class="st-bg">${bg ? `<img src="${esc(bg)}" alt="">` : ""}</div>
    <div class="st-top"><div class="st-bars">${slides.map((_, i) => `<i><b style="width:${i < story.at ? 100 : 0}%"></b></i>`).join("")}</div>
      <div class="st-head"><span class="avatar">${esc(c.name[0])}</span><span class="st-who"><b>${esc(c.name)}</b><span>${esc([`Level ${c.level ?? "?"} ${c.class || ""}`, whenOf(m)].filter(Boolean).join(" · "))}</span></span>
      <button type="button" class="st-share" aria-label="Share this slide"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3.5M8 7l4-4 4 4M8 10.5H6v10h12v-10h-2"/></svg></button><button type="button" class="st-x" aria-label="Close">✕</button></div></div>
    <div class="st-stage">${shot ? `<div class="st-shot"><img src="${esc(shot)}" alt="">${clip && PLAYS ? `<video src="${esc(clip)}" muted playsinline loop preload="auto" disablepictureinpicture disableremoteplayback></video>` : ""}</div>` : scene ? "" : c.cutout ? `<img class="st-art" src="${esc(c.cutout)}" alt="" onload="this.style.setProperty('--shift', (50 - faceX(this) * 100) * .8 + '%');this.style.setProperty('--face', faceX(this) * 100 + '%')">` : `<div class="st-initial">${esc(c.name[0])}</div>`}${scene ? `<canvas class="st-scene" role="img" aria-label="${esc(m.text || m.title)}"></canvas>` : ""}</div>
    <div class="st-t" aria-live="polite"><span class="kicker">${esc(kick)}</span><h2>${esc(m.title)}</h2>${m.text && !(scene && TELLS.has(m.look)) ? `<p>${esc(m.text)}</p>` : ""}${button ? `<button type="button" class="btn gold st-go">${button}</button>` : ""}</div>`;
  face($(".st-head .avatar", el), c.cutout);
  $(".st-x", el).onclick = () => closeStories();
  const share = $(".st-share", el);
  share.onclick = async () => {                                         // the story waits while the share sheet is up
    const box = $(".st-shot", el);
    share.disabled = story.held = true;
    await shareSlide({ c, m, kick, shot, bg, whole: !!clip, box: box && { w: box.clientWidth, h: box.clientHeight }, scene });
    share.disabled = story.held = false;
  };
  const go = $(".st-go", el);
  if (go) go.onclick = () => m.kind === "chapter" ? readChapter(c) : openPath(c);
  const after = slides[story.at + 1], next = after?.clip ? stillOf(after.clip) : after?.shot; if (next) new Image().src = next;
  const film = $(".st-shot video", el), began = performance.now();
  if (film) {
    film.muted = true;                                                  // the attribute alone does not count when it is set from HTML
    film.onplaying = () => film.classList.add("on");
    film.onerror = () => { film.remove(); showStill(); };
  }
  // the still is the high point, so it is not shown before a clip that is about to play up to it, only when one will not
  const pic = $(".st-shot img", el), showStill = () => pic?.classList.remove("wait");
  if (film) pic.classList.add("wait");
  if (clip) pic.onerror = () => { badClips.add(clip); if (story.open && pic.isConnected) drawSlide(); };
  // the scene builds itself up in the first second and a half; its icons join when they arrive
  const canvas = $(".st-scene", el), still = matchMedia("(prefers-reduced-motion: reduce)").matches; let art, drawn = "";
  const paint = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight, dpr = Math.min(3, devicePixelRatio || 1), p = still ? 1 : Math.min(1, story.spent / 1500), now = `${w} ${h} ${p} ${!!art}`;
    if (now === drawn || !w || !h) return;
    drawn = now; canvas.width = w * dpr; canvas.height = h * dpr;
    const g = canvas.getContext("2d"); g.scale(dpr, dpr); drawScene(g, m, w, h, p, art);
  };
  if (canvas) { sceneArt(m, c).then(x => art = x); document.fonts?.load("700 20px Cinzel").then(() => drawn = "").catch(() => {}); }
  story.spent = 0; story.last = performance.now();
  const reads = Math.min(14000, (scene ? 6000 : 4500) + (m.title.length + (m.text || "").length) * 32), bar = $(`.st-bars i:nth-child(${story.at + 1}) b`, el);
  const tick = now => {
    if (!story.open) return;
    const waiting = film?.isConnected && film.readyState < 3 && now - began < 4000;      // a slow clip gets four seconds to start
    if (film?.isConnected) { if (story.held) film.pause(); else if (film.paused) film.play().catch(e => { if (e.name === "NotAllowedError") { film.remove(); showStill(); } }); }   // low power mode refuses: the still stays
    if (film && !waiting && !film.classList.contains("on") && now - began > 4000) showStill();
    const lasts = Math.max(reads, film?.isConnected && film.duration ? Math.min(15000, film.duration * 1000) : 0);
    if (!story.held && !document.hidden && !waiting) story.spent += Math.min(100, now - story.last);
    story.last = now;
    if (canvas) paint();
    bar.style.width = `${Math.min(100, story.spent / lasts * 100)}%`;
    if (story.spent >= lasts) return step(1);
    story.raf = requestAnimationFrame(tick);
  };
  story.raf = requestAnimationFrame(tick);
}
async function readChapter(c) {
  story.held = true;
  try {
    const d = await (await fetch(`/api/character/${encodeURIComponent(c.key)}`, { cache: "no-store" })).json();
    if (!d.stories?.[0]) throw new Error("none");
    closeStories(false);
    $("#sheetcard").innerHTML = storyHTML(d.stories[0], true);
    $("#sheet").hidden = false; $("#sheetcard").scrollTop = 0;
  } catch { story.held = false; toast("Could not open the chapter"); }
}
function openPath(c) {
  story.from = c.key;
  closeStories();
  if (tab() !== "path" && !(IN_APP && shell("tab", "path"))) location.hash = "path";
}
// a character's face in a ring of any size
function face(av, art) {
  if (!av || !art) return;
  const img = new Image(); img.alt = "";
  img.onload = () => { av.textContent = ""; av.appendChild(img); faceCrop(img, av.clientWidth || 40); };
  img.src = art;
}
(() => {
  const el = document.getElementById("story"); let down = null;     // runs before app.js, so no $ yet
  el.addEventListener("pointerdown", e => { if (e.target.closest("button")) return; down = { x: e.clientX, y: e.clientY, at: performance.now() }; story.held = true; });
  const up = e => {
    if (!down) return;
    const dx = e.clientX - down.x, dy = e.clientY - down.y, held = performance.now() - down.at;
    down = null; story.held = false;
    if (e.type === "pointercancel") return;
    if (dy > 90 && dy > Math.abs(dx)) return closeStories();
    if (Math.abs(dx) > 50) return stepWho(dx < 0 ? 1 : -1);
    if (held < 350) step(e.clientX < innerWidth * .32 ? -1 : 1);
  };
  window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
  el.addEventListener("contextmenu", e => e.preventDefault());
  window.addEventListener("keydown", e => {
    if (!story.open) return;
    if (e.key === "Escape") closeStories(); else if (e.key === "ArrowRight") step(1); else if (e.key === "ArrowLeft") step(-1);
  });
})();
