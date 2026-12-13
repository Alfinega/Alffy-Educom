import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { buildExpoManifest, buildWebManifest, uuidFromTag } from "../src/lib/app-updates-manifest";
import { hasSessionToken, hasTwoFactorCookie, openHandoff, safePath, sealHandoff, sessionCookies } from "../src/lib/app-session";

const enc = (s: string) => new TextEncoder().encode(s);

test("app session keeps only EDUCOM cookies and drops cleared ones", () => {
  const first = sessionCookies(["__Secure-educom.two_factor=tf.sig; Path=/; HttpOnly; Secure", "other=1; Path=/"]);
  assert.equal(first, "__Secure-educom.two_factor=tf.sig");
  assert.ok(hasTwoFactorCookie(first) && !hasSessionToken(first));
  const done = sessionCookies(["__Secure-educom.session_token=tok.sig; Path=/", "__Secure-educom.two_factor=; Max-Age=0; Path=/"], first);
  assert.equal(done, "__Secure-educom.session_token=tok.sig");
  assert.ok(hasSessionToken(done));
});

test("hand-off links open once, only within 60 seconds, and only to EDUCOM paths", () => {
  const t = sealHandoff("__Secure-educom.session_token=tok.sig", "/fees");
  const v = openHandoff(t);
  assert.equal(v?.cookie, "__Secure-educom.session_token=tok.sig");
  assert.equal(v?.to, "/fees");
  assert.equal(openHandoff(t.slice(0, -2) + "xx"), null, "tampered token");
  assert.equal(safePath("https://evil.example"), "/dashboard");
  assert.equal(safePath("//evil.example"), "/dashboard");
  assert.equal(safePath("/reports/1?term=2"), "/reports/1?term=2");
});

test("Android update manifest follows Expo Updates protocol v1", () => {
  const bundle = enc("var x=1;");
  const png = enc("PNG");
  const files = {
    "android/metadata.json": enc(JSON.stringify({ version: 0, bundler: "metro", fileMetadata: { android: { bundle: "_expo/static/js/android/index-abc.hbc", assets: [{ path: "assets/123", ext: "png" }] } } })),
    "android/_expo/static/js/android/index-abc.hbc": bundle,
    "android/assets/123": png,
  };
  const m = buildExpoManifest("ota-1", files, { runtimeVersion: "1" }, { name: "EDUCOM" }, "2026-12-13T00:00:00.000Z")!;
  assert.match(m.id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(m.id, uuidFromTag("ota-1:android"));
  assert.equal(m.runtimeVersion, "1");
  assert.equal(m.launchAsset.hash, createHash("sha256").update(bundle).digest("base64url"));
  assert.equal(m.launchAsset.url, "https://educom.alfinega.com/updates/files/ota-1/android/_expo/static/js/android/index-abc.hbc");
  assert.equal(m.launchAsset.contentType, "application/javascript");
  assert.deepEqual(m.assets.map((a) => [a.fileExtension, a.contentType]), [[".png", "image/png"]]);
  assert.deepEqual(m.extra, { expoClient: { name: "EDUCOM" } });
});

test("desktop update manifest lists the exported scripts in order", () => {
  const files = { "web/index.html": enc('<div id="root"></div><script src="/_expo/static/js/web/index-1.js" defer></script>'), "web/_expo/static/js/web/index-1.js": enc("x") };
  const m = buildWebManifest("ota-1", files, { runtimeVersion: "1", commit: "abc" }, "2026-12-13T00:00:00.000Z")!;
  assert.deepEqual(m.scripts, ["https://educom.alfinega.com/updates/files/ota-1/web/_expo/static/js/web/index-1.js"]);
  assert.equal(m.commit, "abc");
  assert.notEqual(m.id, uuidFromTag("ota-1:android"));
});
