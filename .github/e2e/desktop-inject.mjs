// Test build only: signs the desktop app in, then clicks features in the menu and reports to a local logger.
// Usage: node .github/e2e/desktop-inject.mjs <session> <stale:0|1>
import { readFileSync, writeFileSync } from "node:fs";

const [session, stale] = process.argv.slice(2);
const runtime = readFileSync("brain/src/app.ts", "utf8").match(/APP_RUNTIME_VERSION = "([^"]+)"/)[1];
const p = "desktop/app/index.html";
const script = `<script>
(function () {
  var LOG = "http://127.0.0.1:8765/log?m=";
  function log(m) { try { fetch(LOG + encodeURIComponent(m)).catch(function () {}); } catch (e) {} }
  // Test machines have no network manager, so WebKit reports "offline" though the local server is reachable.
  try { Object.defineProperty(Navigator.prototype, "onLine", { get: function () { return true; } }); } catch (e) {}
  window.addEventListener("error", function (e) { log("error " + e.message); });
  if (!localStorage.getItem("e2e.started")) {
    localStorage.setItem("e2e.started", "1");
    localStorage.setItem("educom.session", ${JSON.stringify(session)});
    // An update saved by an older installer. The loader must drop it and run this build's own app.
    if (${stale === "1"}) localStorage.setItem("educom.ota", JSON.stringify({ id: "stale-update", commit: "stale", runtime: ${JSON.stringify(runtime)}, build: "an-older-installer", scripts: ["window.__STALE__ = 1"] }));
  }
  // What the app sees at start, for the log.
  setTimeout(function () {
    log("start: online=" + navigator.onLine + " session=" + !!localStorage.getItem("educom.session") + " stale=" + !!window.__STALE__);
    fetch("http://localhost:3000/api/app/notifications", { headers: { "x-educom-session": localStorage.getItem("educom.session") || "" } })
      .then(function (r) { log("server check: HTTP " + r.status); }, function (e) { log("server check failed: " + e); });
  }, 8000);
  function items() { return [].slice.call(document.querySelectorAll("[role=menuitem]")); }
  function press(el) {
    var r = el.getBoundingClientRect();
    ["pointerdown", "mousedown", "pointerup", "mouseup", "click"].forEach(function (k) {
      var Ev = k.indexOf("pointer") === 0 ? PointerEvent : MouseEvent;
      el.dispatchEvent(new Ev(k, { bubbles: true, cancelable: true, clientX: r.x + 5, clientY: r.y + 5, pointerId: 1, isPrimary: true, pointerType: "mouse", button: 0, buttons: k.indexOf("down") > 0 ? 1 : 0 }));
    });
  }
  function modules() {
    var all = items();
    var i = all.findIndex(function (e) { return /^Notifications/.test(e.getAttribute("aria-label") || e.textContent); });
    return all.slice(i + 1).filter(function (e) { return !/Account and app/.test(e.textContent); });
  }
  // The menu's feature groups fold (one open at a time), so open group n before looking for a feature in it.
  function groups() { return [].slice.call(document.querySelectorAll("[role=menu] [role=button][aria-expanded]")); }
  function step(n) {
    if (window.__STALE__) { log("FAIL the stale update ran"); return; }
    var g = groups();
    log("menu groups: " + g.map(function (e) { return e.textContent; }).join(" | "));
    if (g.length && g[n % g.length].getAttribute("aria-expanded") !== "true") { press(g[n % g.length]); setTimeout(function () { pick(n); }, 1500); return; }
    pick(n);
  }
  function pick(n) {
    var m = modules();
    log("menu " + items().length + " items: " + items().map(function (e) { return e.textContent; }).join(" | "));
    var el = groups().length ? m[0] : m[n];
    if (!el) { log("FAIL no module " + n); return; }
    log("click " + el.textContent);
    press(el);
    setTimeout(function () {
      // Every open window, by label. Features must not add any (old installers opened "web-..." windows).
      try {
        var W = window.__TAURI__ && window.__TAURI__.window;
        if (W && W.getAllWindows) Promise.resolve(W.getAllWindows()).then(function (ws) { log("windows " + ws.map(function (w) { return w.label; }).join(",")); }, function (e) { log("windows unknown " + e); });
      } catch (e) { log("windows unknown " + e); }
      var err = document.body.innerText.indexOf("This page couldn't open.") >= 0;
      log((err ? "FAIL page error: " + document.body.innerText.slice(document.body.innerText.indexOf("This page couldn't open."), 400) : "shown") + " after " + el.textContent);
    }, 8000);
  }
  setTimeout(function () { step(0); }, 35000);
  setTimeout(function () { step(1); }, 55000);
  setTimeout(function () { step(2); }, 75000);
  // A live lesson's start: the page asks for the camera and microphone and starts sending them.
  // It runs in the same page view as features and reports its own status to the logger.
  setTimeout(function () {
    try {
      var inv = window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke;
      if (!inv) { log("FAIL camera test: no Tauri"); return; }
      Promise.resolve(inv("show_page", { url: "http://localhost:3000/e2e-gum.html", x: 260, y: 0, width: 800, height: 600 }))
        .then(function () { log("camera page opened"); }, function (e) { log("FAIL camera page: " + e); });
    } catch (e) { log("FAIL camera page: " + e); }
  }, 95000);
  setTimeout(function () { log("done"); }, 125000);
})();
</script>`;
writeFileSync(p, readFileSync(p, "utf8").replace("<head>", "<head>" + script));
console.log("Injected the test script");
