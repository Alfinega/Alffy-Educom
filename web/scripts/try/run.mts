// @ts-nocheck
// Temporary, never merged: EDUCOM's real class screen, connection code and Cloudflare code in real browsers, against
// Cloudflare itself. Only the room's database is replaced, by a small one in memory. No EDUCOM data is touched.
// Prints pass or FAIL, never a key, an address or a session.
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import * as rt from "../../src/lib/realtime";
import { screen } from "../../src/lib/content-filter";
import { maySpeak, mayVideo, sameRoom, roomNames } from "../../src/lib/breakout-rules";

mkdirSync("scripts/try/out", { recursive: true }); writeFileSync("scripts/try/out/index.html", "Temporary test build.");
if (process.env.VERCEL_ENV !== "preview") process.exit(0);
const here = path.resolve("scripts/try"), log = (...a) => console.log("[try]", ...a);
const clean = { PATH: process.env.PATH, HOME: "/tmp" };
execSync("mkdir -p /tmp/try && cd /tmp/try && echo '{}' > package.json && npm i --ignore-scripts --no-audit --no-fund playwright@1.66.1 @sparticuz/chromium@158.0.1", { env: clean, stdio: "ignore" });
const need = createRequire("/tmp/try/package.json"), { chromium: pw } = need("playwright"), chromium = need("@sparticuz/chromium").default ?? need("@sparticuz/chromium");
const req = createRequire(import.meta.url), esbuild = createRequire(req.resolve("tsx/package.json"))("esbuild");

const bundle = async (rtc) => (await esbuild.build({
  entryPoints: [path.join(here, "page.tsx")], bundle: true, write: false, format: "iife", jsx: "automatic", tsconfig: path.resolve("tsconfig.json"), define: { "process.env.NODE_ENV": '"production"' }, logLevel: "error",
  plugins: [{ name: "swap", setup(b) {
    b.onResolve({ filter: /^\.\/rtc$/ }, () => ({ path: rtc }));
    b.onResolve({ filter: /^next\/navigation$/ }, () => ({ path: "nav", namespace: "stub" }));
    b.onResolve({ filter: /^@\/components\/offline-kit$/ }, () => ({ path: "offline", namespace: "stub" }));
    b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: a.path === "nav" ? "const r={refresh(){},push(){}};export const useRouter=()=>r;export const usePathname=()=>'/'" : "const o={online:true};export const useOffline=()=>o", loader: "js" }));
  } }],
})).outputFiles[0].text;
const js = { before: await bundle(path.join(here, "rtc-before.ts")), after: await bundle(path.resolve("src/app/(app)/online-classes/[id]/rtc.ts")) };
log("bundled", js.before.length, js.after.length, "same code:", js.before === js.after);

/* The room, as api/online-classes/[id]/route.ts keeps it, without the database. */
const rooms = new Map();
const roomOf = (id) => { if (!rooms.has(id)) rooms.set(id, { people: new Map(), breakouts: null, messages: [], openMic: false, audience: id.includes("meeting") ? "staff" : "class", gone: new Set() }); return rooms.get(id); };
function stateFor(c, u) {
  const me = c.people.get(u), host = me.role === "host", open = !!c.breakouts, rules = { audience: c.audience, openMic: c.openMic, breakoutsOpen: open }, viewer = { room: me.room };
  const people = [...c.people].filter(([, p]) => !p.left).map(([id, p]) => { const near = sameRoom(viewer, p, open); return { userId: id, name: id, role: p.role, handUp: null, canSpeak: p.canSpeak, sessionId: near ? p.session : null, tracks: near ? p.tracks.filter((t) => t.kind === "audio" ? maySpeak(p, rules) : t.kind === "video" ? mayVideo(p, c) : p.role === "host") : [], room: p.room, health: null }; }).filter((p) => host || !open || p.room === viewer.room || (p.room === null && viewer.room === null));
  return { lesson: { status: "live", chatOn: true, openMic: c.openMic, startedAt: null, minutes: 40, waitingRoom: false, meeting: c.audience === "staff", breakouts: c.breakouts }, me: { userId: u, host, canSpeak: maySpeak(me, rules), canVideo: mayVideo(me, c), handUp: false, joined: true, waiting: false, room: me.room }, people, waiting: [], messages: c.messages, hidden: [], strokes: [] };
}
async function handle(c, u, o) {
  if (o.op === "join") { const r = c.people.get(u); c.people.set(u, { role: u === "teacher" ? "host" : c.audience === "staff" ? "staff" : "student", canSpeak: r?.canSpeak ?? false, room: null, session: null, tracks: [], left: false }); return { ok: true, video: true, iceServers: await rt.iceServers("00000000-test"), ...stateFor(c, u) }; }
  const r = c.people.get(u); if (!r) throw new Error("Join first");
  const rules = { audience: c.audience, openMic: c.openMic, breakoutsOpen: !!c.breakouts };
  if (["publish", "pull", "renegotiate", "close", "layer"].includes(o.op) && c.gone.has(u)) { c.gone.delete(u); throw Object.assign(new Error("The video connection dropped. Reconnecting…"), { gone: true }); }
  switch (o.op) {
    case "beat": return stateFor(c, u);
    case "leave": r.left = true; r.tracks = []; return { ok: true };
    case "chat": { const s = screen(o.text, { minor: r.role === "student" }); if (s.action === "block") throw new Error(s.reason); c.messages.push({ id: c.messages.length + 1, userId: u, name: u, body: s.text, at: new Date().toISOString(), hidden: false }); return { ok: true }; }
    case "allow": { const p = c.people.get(o.userId); p.canSpeak = o.on; if (!o.on) p.tracks = p.tracks.filter((t) => t.kind !== "audio"); return { ok: true }; }
    case "breakout-open": { c.breakouts = roomNames(2); let i = 0; for (const p of c.people.values()) if (p.role !== "host") p.room = (i++ % 2) + 1; return { ok: true }; }
    case "breakout-close": c.breakouts = null; for (const p of c.people.values()) { p.room = null; if (!maySpeak(p, { ...rules, breakoutsOpen: false })) p.tracks = p.tracks.filter((t) => t.kind !== "audio"); } return { ok: true };
    case "rtc-session": r.session = await rt.newSession(); r.tracks = []; return { sessionId: r.session };
    case "publish": {
      const named = o.tracks.map((t) => ({ ...t, trackName: `${t.kind}-${randomBytes(8).toString("hex")}` }));
      const a = await rt.publishTracks(r.session, o.offer, named.map(({ mid, trackName }) => ({ mid, trackName })));
      const ok = named.filter((t) => !a.tracks?.find((x) => x.mid === t.mid && x.errorCode)), kinds = new Set(ok.map((t) => t.kind));
      r.tracks = [...r.tracks.filter((t) => !kinds.has(t.kind)), ...ok.map((t) => ({ name: t.trackName, kind: t.kind }))];
      return { answer: a.sessionDescription, tracks: named.map((t) => ({ mid: t.mid, kind: t.kind, trackName: t.trackName, ok: ok.includes(t) })) };
    }
    case "pull": {
      const allowed = o.tracks.filter((t) => [...c.people.values()].some((p) => p.session === t.sessionId && !p.left && sameRoom(r, p, !!c.breakouts) && p.tracks.some((x) => x.name === t.trackName)));
      if (!allowed.length) return { tracks: [] };
      const a = await rt.pullTracks(r.session, allowed.map((t) => ({ sessionId: t.sessionId, trackName: t.trackName, preferredRid: t.rid })));
      return { offer: a.requiresImmediateRenegotiation ? a.sessionDescription : undefined, tracks: a.tracks ?? [] };
    }
    case "renegotiate": await rt.renegotiate(r.session, o.answer); return { ok: true };
    case "close": { if (!r.session) return { ok: true }; const a = await rt.closeTracks(r.session, o.mids, o.offer); if (o.kinds?.length) r.tracks = r.tracks.filter((t) => !o.kinds.includes(t.kind)); return { answer: a.sessionDescription }; }
    case "layer": await rt.preferLayer(r.session, o.mids, o.rid); return { ok: true };
    default: return { ok: true };
  }
}
const server = createServer(async (q, s) => {
  const url = new URL(q.url, "http://localhost");
  if (url.pathname === "/before.js" || url.pathname === "/after.js") { s.setHeader("content-type", "text/javascript; charset=utf-8"); return s.end(js[url.pathname.slice(1, -3)]); }
  if (q.method === "POST") {
    let b = ""; for await (const d of q) b += d;
    const u = /u=(\w+)/.exec(q.headers.cookie ?? "")?.[1], c = roomOf(url.pathname.split("/").pop()); s.setHeader("content-type", "application/json");
    try { return s.end(JSON.stringify(await handle(c, u, JSON.parse(b)))); } catch (e) { s.statusCode = 409; return s.end(JSON.stringify({ error: e.message, ...(e.gone || e.sessionGone ? { code: "rtc-gone" } : {}) })); }
  }
  s.setHeader("content-type", "text/html; charset=utf-8"); s.end(`<!doctype html><meta charset=utf-8><div id=root></div><script src="/${url.searchParams.get("v")}.js"></script>`);
}).listen(3111);

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const results = {};
process.on("uncaughtException", (e) => { log("stopped:", String(e).slice(0, 900)); process.exit(0); });
const exe = await chromium.executablePath();
const browser = await pw.launch({ executablePath: exe, headless: true, env: { ...clean, LD_LIBRARY_PATH: process.env.LD_LIBRARY_PATH ?? "/tmp/al2023/lib" }, args: ["--no-sandbox", "--headless=new", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required"] });

async function lesson(v, meeting = false) {
  const c = `${v}-${meeting ? "meeting" : "lesson"}`, room = roomOf(c), out = (results[c] = []);
  const note = (t, good, x = "") => { out.push([t, good]); log(`${c} ${good ? "pass" : "FAIL"} ${t} ${x}`); };
  const until = async (t, f, ms = 14000) => { const from = Date.now(); let v, why = ""; while (Date.now() - from < ms) { v = await f().catch((e) => { why = String(e).split("\n")[0].slice(0, 200); return false; }); if (v) { note(t, true, `${((Date.now() - from) / 1000).toFixed(1)} s`); return true; } await wait(300); } note(t, false, why); return false; };
  const person = async (u) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, permissions: ["camera", "microphone"] });
    await ctx.addCookies([{ name: "u", value: u, url: "http://localhost:3111" }]);
    await ctx.addInitScript(() => {
      const R = window.RTCPeerConnection, all = (window.all = []); window.RTCPeerConnection = class extends R { constructor(o) { super(o); all.push(this); } };
      navigator.mediaDevices.getDisplayMedia = async () => { const k = document.createElement("canvas"); k.width = 960; k.height = 540; const x = k.getContext("2d"); let n = 0; setInterval(() => { x.fillStyle = "#e000e0"; x.fillRect(0, 0, 960, 540); x.fillStyle = "#fff"; x.font = "60px sans-serif"; x.fillText(String(n++), 60 + (n % 20) * 30, 200); }, 200); return k.captureStream(5); };
    });
    const p = await ctx.newPage(); p.on("pageerror", (e) => log(c, u, "page error:", e.message.slice(0, 200)));
    p.on("console", (m) => { if (m.type() === "error" && !/409/.test(m.text())) log(c, u, "console:", m.text().slice(0, 200)); });
    await p.goto(`http://localhost:3111/?c=${c}&v=${v}&host=${u === "teacher" ? 1 : 0}&meeting=${meeting ? 1 : 0}`); await p.click("[data-testid=join-lesson]"); await p.waitForSelector("[data-testid=lesson-room]"); return p;
  };
  // What a person sees: "camera" (the test camera is mostly green), "screen" (magenta), "black", or "nothing" when no new frames come.
  const sees = (p, sel = "[data-testid=lesson-stage] video") => p.evaluate(`(async () => { const v = document.querySelector(${JSON.stringify(sel)}); if (!v) return "no video"; const a = v.getVideoPlaybackQuality().totalVideoFrames; await new Promise((r) => setTimeout(r, 1500)); if (!v.videoWidth || v.getVideoPlaybackQuality().totalVideoFrames - a < 2) return "nothing"; const k = document.createElement("canvas"); k.width = 32; k.height = 18; const x = k.getContext("2d"); x.drawImage(v, 0, 0, 32, 18); const d = x.getImageData(0, 0, 32, 18).data; let r = 0, g = 0, b = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; } const n = d.length / 4; r /= n; g /= n; b /= n; return r + g + b < 60 ? "black" : r > g * 1.7 && b > g * 1.7 ? "screen" : "camera"; })()`);
  const lines = (p) => p.evaluate(`Promise.all(window.all.filter((x) => x.connectionState !== "closed").map(async (pc) => [pc.connectionState, pc.signalingState, ...pc.getTransceivers().map((t) => [t.mid, t.receiver.track.kind, t.direction, t.currentDirection].join("/"))].join(" ")))`);
  const loud = (p) => p.evaluate(`(async () => { const t = [...document.querySelectorAll("audio")].map((a) => a.srcObject && a.srcObject.getAudioTracks()[0]).filter(Boolean); if (!t.length) return false; const c = new AudioContext(); let m = 0; const as = t.map((x) => { const a = c.createAnalyser(); c.createMediaStreamSource(new MediaStream([x])).connect(a); return a; }); for (let i = 0; i < 50; i++) { for (const a of as) { const d = new Float32Array(a.fftSize); a.getFloatTimeDomainData(d); m = Math.max(m, ...d.map(Math.abs)); } await new Promise((r) => setTimeout(r, 40)); } await c.close(); return m > 0.01; })()`);
  const press = (p, name) => p.getByRole("button", { name }).first().click();
  const see = async (t, p, what, ms) => { if (!(await until(t, async () => (await sees(p)) === what, ms))) { log("  last seen:", await sees(p).catch(String), "| teacher", JSON.stringify(await lines(teacher)), "| student", JSON.stringify(await lines(p)), "| says", await p.locator("[role=status]").innerText({ timeout: 500 }).catch(() => "-")); return false; } return true; };

  const teacher = await person("teacher"); await until("teacher's camera is on", () => teacher.getByRole("button", { name: "Camera on" }).isVisible());
  if (meeting) {
    const staff = await person("staffer");
    await see("a colleague sees the host", staff, "camera"); await press(staff, "Camera off");
    const tile = async () => (await sees(teacher, "[data-testid=video-tiles] video")) === "camera";
    await until("the host sees the colleague's camera", tile); await press(staff, "Camera on"); await wait(3000); await press(staff, "Camera off"); await until("and again after it was off and on", tile);
    await press(teacher, "Camera on"); await see("host's camera off", staff, "black"); await press(teacher, "Camera off"); await see("host's camera back on", staff, "camera");
    await teacher.context().close(); await staff.context().close(); return;
  }
  const a = await person("ann"), b = await person("ben");
  await see("Ann sees the teacher", a, "camera"); await see("Ben sees the teacher", b, "camera"); await until("Ann hears the teacher", () => loud(a));
  for (let i = 1; i <= 2; i++) { await press(teacher, "Camera on"); await see(`camera off (${i}): the class sees no picture`, a, "black"); await press(teacher, "Camera off"); await see(`camera back on (${i}): Ann sees the teacher`, a, "camera"); await see(`camera back on (${i}): Ben sees the teacher`, b, "camera"); }
  await press(teacher, "Camera on"); await wait(12000); await press(teacher, "Camera off"); await see("camera off for 12 seconds and on: Ann sees the teacher", a, "camera"); await see("and so does Ben", b, "camera");
  await press(teacher, "Share screen"); await see("Ann sees the shared screen", a, "screen"); await press(teacher, "Stop sharing"); await see("sharing stopped: Ann sees the teacher", a, "camera");
  await press(teacher, "Share screen"); await see("Ann sees the screen shared a second time", a, "screen"); await see("and so does Ben", b, "screen"); await press(teacher, "Stop sharing"); await see("sharing stopped again: Ann sees the teacher", a, "camera");
  await press(teacher, "Camera on"); await wait(2000); await press(teacher, "Camera off"); await see("camera off and on after sharing: Ben sees the teacher", b, "camera");
  const data = (p) => p.getByLabel("Data use"); await data(a).selectOption("audio"); await wait(4000); await data(a).selectOption("low"); await see("Ann: sound only, then video again", a, "camera"); await until("Ann still hears the teacher", () => loud(a));
  room.people.get("ann").canSpeak = true; await until("Ann may speak", () => a.getByRole("button", { name: "Microphone off" }).isVisible()); await press(a, "Microphone off"); await until("the teacher hears Ann", () => loud(teacher)); await press(a, "Microphone on"); await wait(4000); await press(a, "Microphone off"); await until("the teacher hears Ann a second time", () => loud(teacher)); await see("and Ann still sees the teacher", a, "camera");
  const ask = (p, body) => p.evaluate(`fetch("/api/online-classes/${c}", { method: "POST", body: ${JSON.stringify(JSON.stringify(body))} }).then((r) => r.status)`);
  await ask(teacher, { op: "breakout-open" }); await wait(7000); await ask(teacher, { op: "breakout-close" }); await see("back from breakout rooms: Ann sees the teacher", a, "camera"); await see("back from breakout rooms: Ben sees the teacher", b, "camera"); await until("and Ben hears the teacher", () => loud(b));
  // The video service drops the teacher's session (a lost network): the teacher's screen builds a new connection by itself.
  const was = room.people.get("teacher").session; if (await a.getByRole("button", { name: "Microphone on" }).isVisible()) { await press(a, "Microphone on"); await wait(4000); } room.gone.add("teacher"); await press(a, "Microphone off"); await until("the teacher's connection is rebuilt", async () => { const p = room.people.get("teacher"); return p.session !== was && p.tracks.some((t) => t.kind === "video"); });
  await see("after the teacher reconnects: Ann sees the teacher", a, "camera", 25000); await see("after the teacher reconnects: Ben sees the teacher", b, "camera", 25000);
  await press(a, "Leave"); await a.click("[data-testid=join-lesson]"); await see("Ann leaves and comes back", a, "camera"); await until("and hears the teacher", () => loud(a)); await until("the teacher hears Ann after reconnecting", async () => { if (await a.getByRole("button", { name: "Microphone off" }).isVisible()) await press(a, "Microphone off"); return loud(teacher); });
  for (const p of [teacher, a, b]) await p.context().close();
}
const only = (process.env.TRY ?? "none").split(",");
const late = setTimeout(() => { log("out of time"); process.exit(0); }, 20 * 60_000);
await Promise.all(only.map((v) => wait(v === "after" ? 1500 : 0).then(() => v))); if (only[0] !== "none") for (const v of only) for (const m of [false, true]) await lesson(v, m).catch((e) => log(v, "stopped:", String(e).slice(0, 400)));
for (const [k, r] of Object.entries(results)) log("TOTAL", k, r.filter((x) => x[1]).length, "pass,", r.filter((x) => !x[1]).length, "fail:", r.filter((x) => !x[1]).map((x) => x[0]).join(" | "));
for (const [t, cmd] of [["unit tests", "npx tsx --test tests/*.test.ts 2>&1 | grep -E '^(not ok|# (tests|pass|fail))|✖|ℹ (tests|pass|fail)' | head -20"], ["lint", "npx eslint src tests 2>&1 | tail -8; echo lint exit ${PIPESTATUS[0]}"], ["types", "npx next typegen >/dev/null 2>&1; npx tsc --noEmit 2>&1 | grep -v scripts/try | head -8; echo types done"]]) log(t, execSync(cmd, { env: { PATH: process.env.PATH, HOME: "/tmp" }, encoding: "utf8", shell: "/bin/bash" }));
clearTimeout(late); await browser.close(); server.close(); process.exit(0);
