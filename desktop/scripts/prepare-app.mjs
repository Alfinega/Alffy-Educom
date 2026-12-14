// Builds the desktop app's bundled UI: the same app as Android, exported for the web by Expo,
// with a small loader in index.html that can run an over-the-air update instead of the built-in scripts.
// Usage: node desktop/scripts/prepare-app.mjs  (after `npm run export:web -w mobile`)
import { createHash } from "node:crypto";
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, "..", "..", "mobile", "dist-web");
const out = join(here, "..", "app");
if (!existsSync(join(src, "index.html"))) throw new Error(`No web export at ${src}. Run: npm run export:web -w mobile`);

rmSync(out, { recursive: true, force: true });
cpSync(src, out, { recursive: true });

const runtime = readFileSync(join(here, "..", "..", "brain", "src", "app.ts"), "utf8").match(/APP_RUNTIME_VERSION = "([^"]+)"/)?.[1];
if (!runtime) throw new Error("APP_RUNTIME_VERSION not found in brain/src/app.ts");

let html = readFileSync(join(out, "index.html"), "utf8");
const scripts = [...html.matchAll(/<script[^>]*\ssrc="([^"]+)"[^>]*><\/script>/g)].map((m) => m[1]);
if (!scripts.length) throw new Error("The web export has no scripts");
html = html.replace(/<script[^>]*\ssrc="[^"]+"[^>]*><\/script>\s*/g, "");
// Names this build of the app. Export file names carry a content hash, so they change whenever the code does.
const build = createHash("sha256").update(scripts.join("\n")).digest("hex").slice(0, 16);

// The loader. An update is kept in localStorage by src/updates.web.ts. "booting" is set before an update runs and
// cleared by the app once it has drawn its first screen; if it is still set on the next launch, the update
// crashed, so it is dropped and the built-in app runs instead. An update is also kept only for the installed build it was
// downloaded on: after a new installer, an update saved by the old one could be older code, so it is dropped.
const loader = `<script>
(function () {
  var BUILT_IN = ${JSON.stringify(scripts)};
  var RUNTIME = ${JSON.stringify(runtime)};
  var BUILD = ${JSON.stringify(build)};
  window.__EDUCOM_BUILD__ = BUILD;
  function builtIn() {
    BUILT_IN.forEach(function (src) { var s = document.createElement("script"); s.src = src; s.async = false; document.body.appendChild(s); });
  }
  try {
    var ls = window.localStorage;
    var u = JSON.parse(ls.getItem("educom.ota") || "null");
    if (u && ls.getItem("educom.ota.booting") === u.id) { ls.removeItem("educom.ota"); ls.removeItem("educom.ota.booting"); u = null; }
    if (u && u.build !== BUILD) { ls.removeItem("educom.ota"); ls.removeItem("educom.ota.booting"); u = null; }
    if (u && u.runtime === RUNTIME && u.scripts && u.scripts.length) {
      ls.setItem("educom.ota.booting", u.id);
      window.__EDUCOM_UPDATE__ = { id: u.id, commit: u.commit || null };
      u.scripts.forEach(function (code) { var s = document.createElement("script"); s.text = code; document.body.appendChild(s); });
      return;
    }
  } catch (e) { /* fall back to the built-in app */ }
  builtIn();
})();
</script>`;
html = html.replace("</body>", `${loader}\n</body>`);
writeFileSync(join(out, "index.html"), html);
console.log(`Desktop app ready in desktop/app (${scripts.length} script${scripts.length === 1 ? "" : "s"}, runtime ${runtime}, build ${build}).`);
