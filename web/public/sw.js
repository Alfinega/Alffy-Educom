/*
 * EDUCOM offline support (service worker).
 *
 * - Every page you open is saved on this device; when the network is gone (or too slow), the saved copy is shown.
 * - "warm" saves every page you're allowed to open, the pages they link to (a student, a chat, a report card...),
 *   and every script, style sheet and font those pages need, including the 3D campus engine.
 * - Changes made offline (any form: a register, a mark, a chat message, a payment record...) are kept here and
 *   sent in order when the connection is back. The form shows "Saved on this device" in the meantime.
 *
 * Pages are per-user, so the page wipes this cache when someone else signs in or you sign out.
 */
const PAGES = "educom-pages-v1";
const STATIC = "educom-static-v1";
const NETWORK_WAIT_MS = 7000; // after this long, show the saved copy instead of a blank screen
const MAX_PAGES = 400;

// Never saved: signing in, account security, API routes, and the redirect-only start page.
const NEVER = [/^\/offline-forget\.html$/, /^\/maintenance$/, /^\/denied$/, /^\/login(\/|$)/, /^\/account(\/|$)/, /^\/api\//, /^\/start$/, /^\/updates\//, /^\/download\/files\//, /^\/sw\.js$/, /^\/attend\//, /^\/attendance\/qr/];
// Opened on request only, never fetched in the background: every look at a safeguarding case is audited.
const NO_PREFETCH = [/^\/safeguarding\/[^/]+$/, /^\/admissions\/new$/, /^\/students\/new$/];

const cacheable = (path) => !NEVER.some((r) => r.test(path));

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    const keep = new Set([PAGES, STATIC]);
    for (const k of await caches.keys()) if (k.startsWith("educom-") && !keep.has(k)) await caches.delete(k);
    await self.clients.claim();
  })());
});

const pageKey = (url) => url.origin + url.pathname + url.search;
const isRsc = (req, url) => req.headers.get("RSC") === "1" || url.searchParams.has("_rsc");

/** Store a copy of a page with the time it was saved, so the offline banner can say how old it is. */
async function savePage(key, res) {
  const html = await res.text();
  // Error and status screens (not found, no access, something went wrong, maintenance) never replace a saved page.
  if (html.includes('name="educom-error"')) return;
  const saved = new Response(html, { status: 200, headers: { "content-type": "text/html; charset=utf-8", "x-educom-saved-at": new Date().toISOString() } });
  await (await caches.open(PAGES)).put(key, saved);
}

async function savedPage(url) {
  const c = await caches.open(PAGES);
  const hit = (await c.match(pageKey(url), { ignoreVary: true })) || (await c.match(url.origin + url.pathname, { ignoreSearch: true, ignoreVary: true }));
  if (!hit) return null;
  const at = hit.headers.get("x-educom-saved-at") || "";
  const html = (await hit.text()).replace("<head>", `<head><meta name="educom-saved-at" content="${at}">`);
  return new Response(html, { status: 200, headers: { "content-type": "text/html; charset=utf-8", "x-educom-live": "0" } });
}

// The Alffy (Alfinega) emblem, inline so it shows even when nothing else is saved (public/brand/alffy-icon.svg).
const LOGO = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="56" height="56" aria-hidden="true"><defs><linearGradient id="silver" gradientUnits="userSpaceOnUse" x1="56" y1="28" x2="456" y2="392">  <stop offset="0" stop-color="#F6F6F8"/>  <stop offset="0.45" stop-color="#C9CBD3"/>  <stop offset="0.55" stop-color="#E9EAEE"/>  <stop offset="1" stop-color="#8E919C"/></linearGradient><radialGradient id="bg" cx="0.5" cy="0.35" r="0.75">  <stop offset="0" stop-color="#1A1C24"/>  <stop offset="1" stop-color="#08090E"/></radialGradient>  </defs><rect width="512" height="512" rx="112" fill="url(#bg)"/><g transform="translate(56.32 86.20) scale(0.7800)"><g fill="url(#silver)"><path d="M164.00 28.00 L182.00 28.00 L64.00 392.00 L46.00 392.00 Z"/><path d="M164.00 28.00 L182.00 28.00 L182.00 392.00 L164.00 392.00 Z"/><path d="M247.00 28.00 L265.00 28.00 L265.00 392.00 L247.00 392.00 Z"/><path d="M330.00 28.00 L348.00 28.00 L348.00 392.00 L330.00 392.00 Z"/><path d="M330.00 28.00 L348.00 28.00 L466.00 392.00 L448.00 392.00 Z"/><path d="M56.00 211.00 L456.00 211.00 L456.00 229.00 L56.00 229.00 Z"/></g></g></svg>`;

function notSavedPage(url) {
  const path = url.pathname.replace(/[<>&"']/g, "");
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="educom-saved-at" content="none"><meta name="educom-error" content="offline"><title>You're offline · EDUCOM</title>
<style>:root{color-scheme:light dark;--bg:#fafaf9;--card:#fff;--ink:#14201a;--muted:#57534e;--line:#e7e5e4;--brand:#17724a}
@media (prefers-color-scheme:dark){:root{--bg:#0f1311;--card:#161c19;--ink:#e7ece9;--muted:#9ca8a1;--line:#29322e}.pill{color:#f3cf86;border-color:#7a5d1d}}
*{box-sizing:border-box}body{font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;margin:0;display:grid;place-items:center;min-height:100vh;padding:1rem;background:var(--bg);color:var(--ink)}
main{max-width:30rem;width:100%;text-align:center;background:var(--card);border:1px solid var(--line);border-radius:.9rem;padding:2rem 1.5rem}svg{border-radius:.8rem}
.pill{display:inline-block;margin-top:1rem;font-size:.72rem;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:#92400e;border:1px solid #fcd34d;border-radius:999px;padding:.1rem .6rem}
h1{font-size:1.45rem;margin:.75rem 0 .4rem}p{color:var(--muted);line-height:1.55;margin:.4rem 0}code{font-size:.85em}
.row{display:flex;gap:.5rem;justify-content:center;flex-wrap:wrap;margin-top:1.25rem}a,button{font:inherit;font-size:.9rem;font-weight:500;border-radius:.5rem;padding:.5rem .9rem;cursor:pointer;text-decoration:none}
button{background:var(--brand);color:#fff;border:0}a{color:var(--ink);border:1px solid var(--line)}</style></head>
<body><main>${LOGO}<div><span class="pill">Offline</span></div><h1>You're offline</h1>
<p>This page (<code>${path}</code>) hasn't been saved on this device yet. Pages are saved after you open them, or when EDUCOM saves everything in the background while you're online.</p>
<p>Changes you make on saved pages are kept here and sent as soon as you're back online.</p>
<div class="row"><button type="button" onclick="location.reload()">Try again</button><a href="/dashboard">Go to dashboard</a><a href="javascript:history.back()">Back</a></div></main>
<script>addEventListener("online",()=>location.reload())</script></body></html>`;
  return new Response(html, { status: 200, headers: { "content-type": "text/html; charset=utf-8", "x-educom-live": "0" } });
}

async function navigate(event, req, url) {
  const save = cacheable(url.pathname);
  const network = fetch(req).then(async (res) => {
    const down = res.status >= 500 || res.headers.get("x-educom-maintenance") === "1";
    // Only a real copy of this page: not a redirect (e.g. to sign-in when the session ended) and not an outage.
    if (save && !down && !res.redirected && res.status === 200 && (res.headers.get("content-type") || "").includes("text/html")) {
      event.waitUntil(savePage(pageKey(url), res.clone()).catch(() => {}));
    }
    // EDUCOM is down or in maintenance: keep working from the saved copy where there is one.
    if (save && down) return (await savedPage(url)) || res;
    return res;
  });
  network.catch(() => {});
  if (!save) return network;
  // Slow connection: after a few seconds show the saved copy rather than a blank screen.
  const slow = new Promise((r) => setTimeout(r, NETWORK_WAIT_MS)).then(() => savedPage(url));
  try {
    const first = await Promise.race([network, slow]);
    if (first) return first;
    return await network;
  } catch {
    return (await savedPage(url)) || notSavedPage(url);
  }
}

async function staticFile(req) {
  const c = await caches.open(STATIC);
  const hit = await c.match(req, { ignoreVary: true });
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) c.put(req, res.clone()).catch(() => {});
  return res;
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method === "POST" && req.headers.get("Next-Action")) return event.respondWith(action(req));
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/_next/static/")) return event.respondWith(staticFile(req));
  if (isRsc(req, url)) return; // client-side navigation: if it fails, Next loads the page in full, which lands below
  if (req.mode === "navigate") return event.respondWith(navigate(event, req, url).then((r) => { if (r.headers.get("x-educom-live") !== "0") event.waitUntil(flush()); return r; }));
  if (url.pathname === "/favicon.ico") return event.respondWith(staticFile(req));
});

// ---- Saving everything in the background ----

const ASSET = /(?:\/_next\/)?(static\/[A-Za-z0-9_\-./~]+?\.(?:js|css|woff2?|png|svg|wasm))/g;
const LINK = /href="(\/[^"#?\s]*)"/g;

function assetsIn(text, into) {
  for (const m of text.matchAll(ASSET)) into.add("/_next/" + m[1]);
}

async function saveAsset(path, seen, scan) {
  const c = await caches.open(STATIC);
  const url = self.location.origin + path;
  let res = await c.match(url);
  if (!res) {
    const r = await fetch(url);
    if (!r.ok) return;
    await c.put(url, r.clone());
    res = r;
  }
  if (/\.(js|css)$/.test(path)) {
    const found = new Set();
    assetsIn(await res.text(), found);
    for (const f of found) if (!seen.has(f)) { seen.add(f); scan.push(f); }
  }
}

async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const it = items[i++]; try { await fn(it); } catch { /* skip */ } } }));
}

async function warm(pages, report) {
  const roots = pages.map((p) => p.replace(/\/$/, "")).filter(Boolean);
  const queue = [...new Set(pages)];
  const seenPages = new Set(queue);
  const assets = new Set();
  const depths = new Map();
  let saved = 0, failed = 0, i = 0;
  const visit = async (path, depth) => {
    const url = new URL(path, self.location.origin);
    const res = await fetch(url, { credentials: "include", redirect: "manual", headers: { "x-educom-prefetch": "1" } });
    if (res.status !== 200 || res.headers.get("x-educom-maintenance") === "1" || !(res.headers.get("content-type") || "").includes("text/html")) { failed++; return; }
    const html = await res.clone().text();
    await savePage(pageKey(url), res);
    saved++;
    assetsIn(html, assets);
    if (depth > 0) return;
    // One level down: the student, chat, report card or order pages that this page links to.
    for (const m of html.matchAll(LINK)) {
      const p = m[1].replace(/\/$/, "");
      if (seenPages.size >= MAX_PAGES || seenPages.has(p) || !cacheable(p) || NO_PREFETCH.some((r) => r.test(p))) continue;
      if (!roots.some((r) => p.startsWith(r + "/"))) continue;
      seenPages.add(p);
      queue.push(p);
      depths.set(p, 1);
    }
  };
  while (i < queue.length) {
    const batch = queue.slice(i, i + 4);
    i += batch.length;
    await Promise.all(batch.map((p) => visit(p, depths.get(p) || 0).catch(() => { failed++; })));
    report({ type: "progress", saved, total: queue.length });
  }
  // Scripts, styles and fonts, following the chunks that scripts load later (the 3D engine is one of those).
  const seen = new Set(assets);
  const scan = [...assets];
  let done = 0;
  while (done < scan.length) {
    const batch = scan.slice(done);
    done = scan.length;
    await pool(batch, 6, (a) => saveAsset(a, seen, scan));
  }
  // Drop saved pages you can no longer open (a role changed), but keep the ones you opened with filters.
  const c = await caches.open(PAGES);
  for (const k of await c.keys()) {
    const u = new URL(k.url);
    if (!u.search && !seenPages.has(u.pathname) && !seenPages.has(u.pathname.replace(/\/$/, ""))) await c.delete(k);
  }
  return { saved, failed, files: seen.size };
}

self.addEventListener("message", (event) => {
  const msg = event.data || {};
  const port = event.ports && event.ports[0];
  const reply = (m) => { try { port ? port.postMessage(m) : event.source && event.source.postMessage(m); } catch { /* page gone */ } };
  if (msg.type === "warm") {
    event.waitUntil(warm(msg.pages || [], reply).then((r) => reply({ type: "done", ...r }), (e) => reply({ type: "error", message: String(e) })));
  } else if (msg.type === "owner") {
    // The signed-in person and school. Changes saved offline are only ever sent for the person who made them.
    event.waitUntil((async () => {
      const prev = await getMeta("owner");
      if (prev && prev !== msg.owner) await caches.delete(PAGES);
      await setMeta("owner", msg.owner);
      if (msg.page && msg.title) await setMeta("title:" + msg.page, msg.title);
      reply({ type: "owner", changed: !!prev && prev !== msg.owner });
    })());
  } else if (msg.type === "flush") {
    event.waitUntil(flush().then(() => reply({ type: "flush-done" })));
  } else if (msg.type === "status") {
    event.waitUntil((async () => {
      const owner = await getMeta("owner");
      const items = (await allQueued()).filter((i) => i.owner === owner).map((i) => ({ title: i.title, page: i.page, at: i.at }));
      const pages = (await (await caches.open(PAGES)).keys()).length;
      reply({ type: "status", queued: items, pages, problems: (await getMeta("problems")) || [] });
    })());
  } else if (msg.type === "clear-problems") {
    event.waitUntil(setMeta("problems", []).then(() => reply({ type: "ok" })));
  } else if (msg.type === "wipe") {
    // Signing out: forget this person's pages and anything they hadn't sent.
    event.waitUntil((async () => {
      await caches.delete(PAGES);
      await tx("outbox", "readwrite", (s) => s.clear());
      await setMeta("owner", null);
      await setMeta("problems", []);
      reply({ type: "wiped" });
    })());
  }
});

// ---- Changes made offline ----

// Pages whose changes must happen live: API keys are shown once, support sign-in and safety switches are
// time-critical, bulk import needs the file, and starting or ending a live lesson only makes sense now.
const ONLINE_ONLY = [/^\/online-classes\/[^/]+$/, /^\/api-keys/, /^\/impersonation/, /^\/switches/, /^\/import/, /^\/login/, /^\/account/, /^\/attend\//, /^\/attendance\/qr/];
// The exam runner keeps answers on the device itself and sends them when it can; let it see the failure.
const SELF_MANAGED = [/^\/exams\/[^/]+$/];
const KEEP_HEADERS = ["next-action", "next-router-state-tree", "next-url", "content-type", "accept", "x-deployment-id"];

function idb() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open("educom-offline", 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore("outbox", { keyPath: "id", autoIncrement: true });
      r.result.createObjectStore("meta");
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
async function tx(store, mode, fn) {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const out = fn(t.objectStore(store));
    t.oncomplete = () => resolve(out && "result" in out ? out.result : out);
    t.onerror = () => reject(t.error);
  });
}
const getMeta = (k) => tx("meta", "readonly", (s) => s.get(k));
const setMeta = (k, v) => tx("meta", "readwrite", (s) => s.put(v, k));
const allQueued = () => tx("outbox", "readonly", (s) => s.getAll());

/** What a form gets back while offline: React shows it like any other result ("Saved on this device"). */
function actionReply(result) {
  return new Response("0:" + JSON.stringify({ a: result }) + "\n", { status: 200, headers: { "content-type": "text/x-component" } });
}

async function broadcast(msg) {
  for (const c of await self.clients.matchAll({ includeUncontrolled: true })) c.postMessage(msg);
}

async function action(req) {
  const copy = req.clone();
  try {
    return await fetch(req);
  } catch {
    // No connection: the request never reached EDUCOM, so it's safe to keep it and send it later.
    const page = new URL(copy.url);
    if (SELF_MANAGED.some((r) => r.test(page.pathname))) return Response.error();
    if (ONLINE_ONLY.some((r) => r.test(page.pathname))) {
      return actionReply({ error: "You're offline. This needs an internet connection; try again when you're back online." });
    }
    const headers = {};
    for (const h of KEEP_HEADERS) { const v = copy.headers.get(h); if (v) headers[h] = v; }
    const item = {
      url: copy.url, headers, body: await copy.arrayBuffer(), at: Date.now(),
      owner: (await getMeta("owner")) || null, page: page.pathname, title: (await getMeta("title:" + page.pathname)) || page.pathname,
    };
    await tx("outbox", "readwrite", (s) => s.add(item));
    const n = (await allQueued()).length;
    broadcast({ type: "queued", count: n, page: page.pathname });
    return actionReply({ ok: "You're offline. Saved on this device; it will be sent as soon as you're back online." });
  }
}

let flushing = null;
/** Send what was saved offline, oldest first. Stops at the first network failure and tries again later. */
function flush() {
  if (flushing) return flushing;
  flushing = (async () => {
    const owner = await getMeta("owner");
    const items = (await allQueued()).filter((i) => i.owner === owner);
    if (!items.length) return;
    let sent = 0;
    const problems = [];
    for (const it of items) {
      let res;
      try {
        res = await fetch(it.url, { method: "POST", headers: it.headers, body: it.body, credentials: "include" });
      } catch {
        break; // still offline
      }
      let problem = null;
      if (res.headers.get("x-nextjs-action-not-found") === "1") problem = "EDUCOM was updated since this change was made, so it couldn't be sent. Please make it again.";
      else if (res.status >= 400) problem = res.status === 401 || res.status === 403 ? "You were signed out before this could be sent. Please make it again." : "EDUCOM couldn't save this change.";
      else {
        const text = await res.text().catch(() => "");
        const m = /^0:(\{.*)$/m.exec(text);
        try { const a = m && JSON.parse(m[1]).a; if (a && typeof a.error === "string") problem = a.error; } catch { /* not a form result */ }
      }
      await tx("outbox", "readwrite", (s) => s.delete(it.id));
      if (problem) problems.push({ title: it.title, at: it.at, message: problem }); else sent++;
    }
    const left = (await allQueued()).filter((i) => i.owner === owner).length;
    if (problems.length) await setMeta("problems", [...((await getMeta("problems")) || []), ...problems].slice(-50));
    if (sent || problems.length) broadcast({ type: "flushed", sent, problems, count: left });
  })().finally(() => { flushing = null; });
  return flushing;
}

self.addEventListener("sync", (e) => { if (e.tag === "educom-outbox") e.waitUntil(flush()); });

// Push notifications from the server (C-EDU-058): the bell's notices, shown when EDUCOM isn't open.
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: e.data ? e.data.text() : "EDUCOM" }; }
  const url = typeof d.url === "string" && d.url.startsWith("/") ? d.url : "/notifications";
  e.waitUntil(self.registration.showNotification(String(d.title || "EDUCOM").slice(0, 120), { body: String(d.body || "").slice(0, 240), icon: "/brand/png/icon-192.png", badge: "/brand/png/icon-192.png", data: { url }, tag: url }));
});

// System notifications (see src/lib/device-notices.ts): tapping one opens or focuses EDUCOM at its page.
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || "/", self.location.origin).href;
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const same = all.find((c) => c.url.startsWith(self.location.origin));
    if (same) { await same.focus(); if ("navigate" in same && same.url !== url) await same.navigate(url).catch(() => {}); return; }
    await self.clients.openWindow(url);
  })());
});
