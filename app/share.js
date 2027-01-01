// Share a story slide: drawn again as a 1080x1920 picture, only when Share is tapped, and handed to the phone's share
// sheet. It holds what the slide shows and nothing else: no server address, no realm, no more of a screenshot than was on
// screen. How long ago it happened is left out, as it would be wrong by the time anyone sees it. Nothing is uploaded.
// Loaded after scenes.js and before stories.js; uses faceX and toast from app.js at call time.
const CARD = { w: 1080, h: 1920, k: 1080 / 390, pad: 60, head: 130, foot: 210 };   // k: a phone's points to the card's pixels. head and foot stay clear of Instagram's own bars

// the part of a screenshot the slide shows (.st-shot img: cover, then 1.42 larger about 50% 52%), and inside that the largest
// piece with the card's shape. Never outside what was on screen, whatever the window's shape.
function shotCrop(iw, ih, boxW, boxH, outW, outH, zoom = 1.42) {
  const s = Math.max(boxW / iw, boxH / ih) * zoom, w = boxW / s, h = boxH / s;
  const x = iw / 2 + (0 - .5) * w, y = ih / 2 + (.52 - .5) * boxH / (s / zoom) - .52 * h;
  const cw = Math.min(w, h * outW / outH), ch = cw * outH / outW;
  return { x: x + (w - cw) / 2, y: y + (h - ch) / 2, w: cw, h: ch };
}
// words into at most `max` lines; a word too long for a line is broken, text too long for the lines ends in "…"
function wrapLines(text, width, max, measure) {
  const lines = []; let line = "";
  for (let word of String(text || "").split(/\s+/).filter(Boolean)) {
    if (line && measure(`${line} ${word}`) <= width) { line += ` ${word}`; continue; }
    if (line) lines.push(line);
    while (measure(word) > width && [...word].length > 1) {
      const chars = [...word]; let n = chars.length - 1;
      while (n > 1 && measure(chars.slice(0, n).join("")) > width) n--;
      lines.push(chars.slice(0, n).join("")); word = chars.slice(n).join("");
    }
    line = word;
  }
  if (line) lines.push(line);
  if (lines.length <= max) return lines;
  let last = [...lines[max - 1]];
  while (last.length && measure(`${last.join("").trimEnd()}…`) > width) last.pop();
  return [...lines.slice(0, max - 1), `${last.join("").trimEnd()}…`];
}
function shareName(c, m) { return `${`${c.name}-${m.kind}`.normalize("NFC").replace(/[^\p{L}\p{N}-]+/gu, "-")}.jpg`; }

const picture = src => new Promise(done => { if (!src) return done(null); const i = new Image(); i.onload = () => done(i); i.onerror = () => done(null); i.src = src; });
// Safari has no canvas blur: shrink to a few pixels, then grow in steps, which smooths
function blurred(img) {
  let w = 24, h = 43, side = Math.min(img.naturalWidth, img.naturalHeight * w / h) / 2.1, from = document.createElement("canvas");
  from.width = w * 8; from.height = h * 8;
  from.getContext("2d").drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side * h / w) / 2, side, side * h / w, 0, 0, w * 8, h * 8);
  for (const n of [4, 2, 1, 2, 4, 8, 16]) {
    const to = document.createElement("canvas"); to.width = w * n; to.height = h * n;
    const g = to.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(from, 0, 0, to.width, to.height);
    from = to;
  }
  return from;
}

/** As wrapLines, in as few lines but of about the same length: no single word left alone on the last one. */
function evenLines(s, max, most, width) {
  const lines = wrapLines(s, max, most, width);
  if (lines.length < 2 || lines.at(-1).endsWith("…")) return lines;
  for (let best = lines, w = max * .96; ; w *= .96) { const l = wrapLines(s, w, most + 1, width); if (l.length > lines.length || l.some(x => width(x) > w)) return best; best = l; }
}

/** The slide as a JPEG. s: { c, m, kick, shot, bg, box } as drawSlide worked them out; box is the screenshot's size on screen; scene: the slide draws its own data (scenes.js); whole: a clip's still, shown without the enlargement. */
async function slideCard({ c, m, kick, shot, bg, box, whole, scene }) {
  const css = getComputedStyle(document.documentElement), v = n => css.getPropertyValue(n).trim(), { w: W, h: H, k, pad, head, foot } = CARD;
  const display = v("--display"), body = v("--body"), prose = v("--prose"), ink = a => `rgba(11, 8, 20, ${a})`;
  const [art, photo, back, icons] = await Promise.all([picture(c.cutout), picture(shot), picture(bg), scene ? sceneArt(m, c) : null, document.fonts.load(`700 40px ${display}`).catch(() => {})]);
  if (shot && !photo) throw new Error("the picture did not load");
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const g = cv.getContext("2d"); g.imageSmoothingQuality = "high"; g.textBaseline = "alphabetic";
  const fade = (y0, y1, stops) => { const f = g.createLinearGradient(0, y0, 0, y1); for (const [at, a] of stops) f.addColorStop(at, ink(a)); g.fillStyle = f; };

  // the night, its violet light, then the day's screenshot out of focus
  g.fillStyle = v("--bg"); g.fillRect(0, 0, W, H);
  if (back) { g.drawImage(blurred(back), 0, 0, W, H); g.fillStyle = ink(.42); g.fillRect(0, 0, W, H); }
  else {
    const glow = g.createRadialGradient(W / 2, H * .34, 0, W / 2, H * .34, W * .95);
    glow.addColorStop(0, `rgba(${glowOf(m)}, .42)`); glow.addColorStop(1, `rgba(${glowOf(m)}, 0)`);
    g.fillStyle = glow; g.fillRect(0, 0, W, H);
  }

  // the words are measured first: they sit on the bottom edge and the art stands behind them
  const above = scene && TOP.has(m.look), wide = W - pad * 2, titleSize = (m.title.length > 44 ? 26 : 32) * k, titleFont = `800 ${titleSize}px ${display}`, textSize = (m.kind === "chapter" ? 17 : 16.5) * k, textFont = `400 ${textSize}px ${m.kind === "chapter" ? prose : body}`;
  const measure = font => { g.font = font; return s => g.measureText(s).width; };
  const title = evenLines(m.title, wide, 3, measure(titleFont)), text = wrapLines(scene && TELLS.has(m.look) ? "" : m.text, wide, 5, measure(textFont));
  const titleLine = titleSize * 1.1, textLine = textSize * 1.45, gap = text.length ? 10 * k : 0;
  const top = above ? head + 62 * k : H - foot - text.length * textLine - gap - title.length * titleLine - (kick ? 22 * k : 0);
  const below = top + (kick ? 22 * k : 0) + title.length * titleLine + gap + text.length * textLine;   // where the words end

  // the screenshot, the character, or their initial
  if (photo && !scene) {
    const h = Math.round(H * .88), p = shotCrop(photo.naturalWidth, photo.naturalHeight, box?.w || W, box?.h || h, W, h, whole ? 1 : 1.42);
    g.drawImage(photo, p.x, p.y, p.w, p.h, 0, 0, W, h);
    fade(0, head + 340, [[0, .8], [.45, .62], [1, 0]]); g.fillRect(0, 0, W, head + 340);
  } else if (scene) { /* below */ } else if (art && (m.look === "art" && m.kind !== "death" && m.pose)) {
    const near = m.pose === 1, h = H * (near ? 1.4 : .78), w = h * art.naturalWidth / art.naturalHeight, x = W * (near ? .5 : .74), y = head + (near ? 200 : 160);
    g.save(); g.beginPath(); g.rect(0, 0, W, H); g.clip(); g.translate(x, y); if (!near) g.scale(-1, 1); g.drawImage(art, -faceX(art) * w, 0, w, h); g.restore();
  } else if (art) {
    const h = H * .58, w = h * art.naturalWidth / art.naturalHeight, shift = (50 - faceX(art) * 100) * .8 / 100;
    if (m.look === "art" && m.kind === "death") g.filter = "brightness(0)";
    g.save(); g.shadowColor = "rgba(0, 0, 0, .55)"; g.shadowBlur = 26 * k; g.shadowOffsetY = 10 * k;
    g.drawImage(art, W / 2 - w / 2 + shift * w, head + 170, w, h); g.restore();
  } else {
    g.fillStyle = "rgba(245, 196, 81, .28)"; g.font = `700 ${200 * k}px ${display}`; g.textAlign = "center";
    g.fillText([...c.name][0], W / 2, H * .5); g.textAlign = "left";
  }
  if (scene) {
    const y0 = above ? below + 14 * k : head + 62 * k, y1 = above ? H - foot + 20 * k : top - 18 * k;
    g.save(); g.translate(0, y0); g.scale(k, k); drawScene(g, m, W / k, (y1 - y0) / k, 1, icons); g.restore();
  }
  const from = top - 84 * k;
  if (!scene) fade(from, H, [[0, 0], [76 * k / (H - from), .82], [Math.max(.6, 76 * k / (H - from)), .95], [1, 1]]); if (!scene) g.fillRect(0, from, W, H - from);

  // who
  const r = 20 * k, cx = pad + r, cy = head + r;
  g.save(); g.beginPath(); g.arc(cx, cy, r, 0, 7); g.clip();
  const ring = g.createRadialGradient(cx, cy - r * .4, 0, cx, cy - r * .4, r * 1.6); ring.addColorStop(0, "#5b3aa8"); ring.addColorStop(1, "#23164a");
  g.fillStyle = ring; g.fillRect(cx - r, cy - r, r * 2, r * 2);
  if (art) { const h = r * 2 * 3.6, w = h * art.naturalWidth / art.naturalHeight; g.drawImage(art, cx - faceX(art) * w, cy - r - r / 10, w, h); }   // as faceCrop
  else { g.fillStyle = v("--gold"); g.font = `700 ${18 * k}px ${display}`; g.textAlign = "center"; g.fillText([...c.name][0], cx, cy + 6.5 * k); g.textAlign = "left"; }
  g.restore();
  g.beginPath(); g.arc(cx, cy, r, 0, 7); g.strokeStyle = "rgba(245, 196, 81, .7)"; g.lineWidth = 1.5 * k; g.stroke();
  const nx = pad + r * 2 + 10 * k, brand = "altstar ✦", brandFont = `700 ${13 * k}px ${display}`, bw = measure(brandFont)(brand), nw = W - pad - nx - bw - 12 * k, nameFont = `700 ${17 * k}px ${display}`, lineFont = `400 ${13 * k}px ${body}`;
  const name = wrapLines(c.name, nw, 1, measure(nameFont)); g.fillStyle = v("--text"); g.fillText(name[0], nx, cy - 2 * k);
  const line = wrapLines(`Level ${c.level ?? "?"} ${c.class || ""}`, nw, 1, measure(lineFont)); g.fillStyle = "rgba(244, 241, 250, .85)"; g.fillText(line[0], nx, cy + 15 * k);

  g.font = brandFont; g.fillStyle = v("--gold"); g.fillText(brand, W - pad - bw, cy + 4.5 * k);   // where it came from

  // what
  let y = top;
  if (kick) { g.font = `700 ${13 * k}px ${body}`; g.fillStyle = v("--gold"); g.fillText(kick, pad, y + 13 * k); y += 22 * k; }
  g.font = titleFont; g.fillStyle = "#fff"; for (const s of title) { g.fillText(s, pad, y + titleLine * .8); y += titleLine; }
  y += gap;
  g.font = textFont; g.fillStyle = "rgba(244, 241, 250, .92)"; for (const s of text) { g.fillText(s, pad, y + textLine * .72); y += textLine; }

  const blob = await new Promise(done => cv.toBlob(done, "image/jpeg", .92));
  if (!blob) throw new Error("no picture");
  return new File([blob], shareName(c, m), { type: "image/jpeg" });
}

/** → "shared", "closed", "again" (the browser wants a fresh tap), "saved", or "old" (an iPhone app from before sharing). */
async function sendPicture(file) {
  const native = window.webkit?.messageHandlers?.share;               // the iPhone app: its own share sheet, also over plain http
  if (native) {
    const data = await new Promise((done, no) => { const r = new FileReader(); r.onload = () => done(r.result.split(",")[1]); r.onerror = () => no(r.error); r.readAsDataURL(file); });
    return await native.postMessage({ image: data }) ? "shared" : "closed";
  }
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return "shared"; }
    catch (e) { if (e.name === "AbortError") return "closed"; if (e.name === "NotAllowedError") return "again"; throw e; }
  }
  if (document.documentElement.classList.contains("in-app")) return "old";
  const a = document.createElement("a"), url = URL.createObjectURL(file);
  a.href = url; a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60e3);
  return "saved";
}
let ready = null;                                                       // the last picture drawn, for a second tap
async function shareSlide(slide) {
  const id = `${slide.c.key} ${slide.m.id}`;
  try {
    if (ready?.id !== id) ready = { id, file: await slideCard(slide) };
    const how = await sendPicture(ready.file);
    if (how !== "again") ready = null;
    if (how === "saved") toast("Picture saved");
    if (how === "again") toast("Ready. Tap Share again");
    if (how === "old") toast("Update the app to share");
  } catch { ready = null; toast("Could not share this slide"); }
}
