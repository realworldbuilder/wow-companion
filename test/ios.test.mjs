// What App Review reads from the files alone. The Swift itself needs a Mac; this does not.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ios = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "ios");
const read = p => fs.readFileSync(path.join(ios, p), "utf8");
const swift = dir => fs.readdirSync(path.join(ios, dir)).filter(f => f.endsWith(".swift")).map(f => read(`${dir}/${f}`)).join("\n");
const keys = s => [...s.matchAll(/<key>([^<]+)<\/key>/g)].map(m => m[1]);

test("plain http is only for the player's own computer, and project.yml says the same as the plists", () => {
  const yml = read("project.yml");
  assert.ok(!yml.includes("NSAllowsArbitraryLoads"));
  const want = ["10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "169.254.0.0/16", "100.64.0.0/10", "ts.net"];
  for (const t of ["Companion", "Widget"]) {
    const plist = keys(read(`${t}/Info.plist`));
    assert.ok(!plist.includes("NSAllowsArbitraryLoads"), t);
    for (const d of want) assert.ok(plist.includes(d), `${t}: ${d}`);
  }
  for (const d of want) assert.equal(yml.split(`${d}`).length - 1, 2, d);
});
test("both bundles carry a privacy manifest that covers what their code uses", () => {
  for (const t of ["Companion", "Widget"]) {
    const m = read(`${t}/PrivacyInfo.xcprivacy`), code = swift(t) + swift("Shared");
    assert.match(m, /<key>NSPrivacyTracking<\/key>\s*<false\/>/);
    if (/UserDefaults|AppStorage/.test(code)) assert.match(m, /NSPrivacyAccessedAPICategoryUserDefaults[\s\S]*CA92\.1/);
    assert.doesNotMatch(code, /systemUptime|attributesOfItem|modificationDate|creationDate|volumeAvailableCapacity|activeInputModes/, `${t}: another required-reason API, declare it`);
  }
});
test("the app links its privacy policy and can delete what is stored online", () => {
  const app = swift("Companion");
  assert.match(app, /Link\("Privacy"/); assert.match(app, /Pairing\.eraseAll\(\)/);
});
