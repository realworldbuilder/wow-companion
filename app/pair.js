// The hosted app's front door (cloud/hub.mjs): a code from your computer, or a look round with the demo character.
// On your own computer's app none of this shows. Loaded before app.js.
const CLOUD = !!window.COMPANION?.cloud, NEEDS_PAIR = CLOUD && !window.COMPANION.paired;
if (CLOUD) document.documentElement.classList.add("in-cloud");
const hubCall = async (method, path, body) => {
  const r = await fetch(`/hub/${path}`, { method, headers: { "x-companion": "1" }, body: body ? JSON.stringify(body) : undefined });
  const out = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(out.error || "Could not reach the server.");
  return out;
};
// In the iPhone app its own screens do this: they hold the connection for every tab and the widgets. True when it took over.
const native = msg => { try { window.webkit.messageHandlers.connection.postMessage(msg); return true; } catch { return false; } };
function showPair() {
  native("signed-out");
  document.documentElement.classList.add("pairing");
  $("#view").innerHTML = `<form class="pair" id="pair"><div class="brand"><img class="mark" src="/apple-touch-icon.png" alt=""><h1>altstar</h1><p>a little piece of another world.</p></div>
    <h2>Connect your character</h2>
    <p>On the computer you play on, run this in Terminal, then type the code it shows.</p>
    <div class="code">npx github:realworldbuilder/wow-companion connect</div>
    <label for="code">Code</label><input id="code" autocomplete="one-time-code" autocapitalize="characters" autocorrect="off" spellcheck="false" maxlength="9" placeholder="ABCD-2345" aria-describedby="pairerr">
    <p class="pair-err" id="pairerr" role="alert"></p>
    <button class="btn gold wide" type="submit">Connect</button><button class="btn wide" type="button" id="trydemo">Look around first</button></form>`;
  const input = $("#code"), err = $("#pairerr");
  const claim = async code => { err.textContent = ""; try { await hubCall("POST", "claim", { code }); location.reload(); } catch (e) { err.textContent = e.message; } };
  input.oninput = () => { const v = input.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8); input.value = v.length > 4 ? `${v.slice(0, 4)}-${v.slice(4)}` : v; };
  $("#pair").onsubmit = e => { e.preventDefault(); if (input.value.length === 9) claim(input.value); else err.textContent = "The code has eight letters and numbers."; };
  $("#trydemo").onclick = () => claim("DEMO");
}
// the pill at the top right: what is connected, and the way out
function cloudSheet() {
  if (native("settings")) return;
  const demo = window.COMPANION.demo;
  $("#sheetcard").innerHTML = `<h2 class="sheet-title">${demo ? "Demo character" : "This phone is connected"}</h2>
    <p class="muted">${demo ? "Connect your own computer to see your characters." : "Your computer sends your characters here after each /reload or logout."}</p>
    <div class="actions"><button class="btn ${demo ? "gold" : ""} wide" id="leave">${demo ? "Connect my character" : "Disconnect this phone"}</button></div>
    ${demo ? "" : `<div class="actions"><button class="btn wide danger" id="erase">Delete everything stored online</button></div>`}`;
  $("#leave").onclick = async () => { try { await hubCall("POST", "leave"); location.reload(); } catch (e) { toast(e.message); } };
  const erase = $("#erase");
  if (erase) erase.onclick = async () => {
    if (!erase.dataset.sure) { erase.dataset.sure = "1"; erase.textContent = "Tap again to delete it all"; return; }
    try { await hubCall("DELETE", "account"); location.reload(); } catch (e) { toast(e.message); }
  };
  $("#sheet").hidden = false;
}
