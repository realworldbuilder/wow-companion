#!/usr/bin/env node
// Phone-sized screenshots without a phone: headless Chrome over the DevTools protocol at 390x844 (iPhone), tall
// enough to show the whole page. `node tools/shoot.mjs http://127.0.0.1:4210/#keys out.png [height]`
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const [url, out, height = "1400"] = process.argv.slice(2);
if (!url || !out) { console.error("usage: shoot.mjs <url> <out.png> [height]"); process.exit(1); }
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "companion-shoot-"));
const port = 9300 + Math.floor(Math.random() * 500);
const chrome = spawn(CHROME, ["--headless=new", "--disable-gpu", "--hide-scrollbars", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "about:blank"], { stdio: "ignore" });
const sleep = ms => new Promise(r => setTimeout(r, ms));
try {
  let targets;
  for (let i = 0; i < 900 && !targets; i++) { try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); } catch { await sleep(100); } }
  const page = targets.find(t => t.type === "page");
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const waiting = new Map();
  ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); } };
  const call = (method, params = {}) => new Promise(res => { const i = ++id; waiting.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  await call("Emulation.setDeviceMetricsOverride", { width: 390, height: Number(height), deviceScaleFactor: 2, mobile: true });
  await call("Emulation.setUserAgentOverride", { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1" });
  await call("Emulation.setTouchEmulationEnabled", { enabled: true });
  await call("Page.enable");
  await call("Page.navigate", { url });
  await sleep(4000);
  // SHOOT_SCROLL_TO=<selector>: scroll that element to the top first (pass a phone height, e.g. 844, for one screen)
  if (process.env.SHOOT_SCROLL_TO) {
    await call("Runtime.evaluate", { expression: `document.querySelector(${JSON.stringify(process.env.SHOOT_SCROLL_TO)})?.scrollIntoView({ block: "start" })` });
    await sleep(800);
  }
  // SHOOT_EVAL=<js>: run it on the page first (open a sheet, a story)
  if (process.env.SHOOT_EVAL) { const r = await call("Runtime.evaluate", { expression: process.env.SHOOT_EVAL, awaitPromise: true, returnByValue: true }); console.log(JSON.stringify(r.result.exceptionDetails || r.result.result?.value)); await sleep(1200); }
  const shot = await call("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  fs.writeFileSync(out, Buffer.from(shot.result.data, "base64"));
  const w = await call("Runtime.evaluate", { expression: "document.documentElement.scrollWidth + 'x' + document.documentElement.scrollHeight", returnByValue: true });
  console.log(`${out}: page ${w.result.result.value}`);
  ws.close();
} finally { chrome.kill("SIGKILL"); await sleep(300); fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
