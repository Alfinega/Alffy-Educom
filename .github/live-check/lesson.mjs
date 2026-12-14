// Live lesson check against a running EDUCOM (default: the live site's demo school).
// A teacher starts a lesson with a fake camera, a student joins, then the teacher shares the screen and stops.
// After each step it records whether the student's video is actually playing (frames going up).
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";

const B = process.env.TARGET || "https://educom.alfinega.com";
const PW = process.env.E2E_PASSWORD;
const out = "live-out"; mkdirSync(out, { recursive: true });
const lines = [];
const log = (...a) => { const s = `[${new Date().toISOString().slice(11, 19)}] ${a.join(" ")}`; console.log(s); lines.push(s); };
const flags = ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--auto-select-desktop-capture-source=Entire screen", "--auto-accept-this-tab-capture", "--autoplay-policy=no-user-gesture-required"];

async function person(browser, email, who) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, permissions: ["camera", "microphone"] });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => log(who, "PAGEERROR", e.message));
  p.on("console", (m) => { if (m.type() === "error" || m.text().startsWith("[lesson]")) log(who, "console", m.type(), m.text().slice(0, 300)); });
  p.on("response", async (r) => {
    if (!r.url().includes("/api/online-classes/") || r.request().method() !== "POST") return;
    let op = ""; try { op = JSON.parse(r.request().postData() || "{}").op; } catch { /* not JSON */ }
    if (op === "beat") return;
    log(who, "api", op, r.status(), r.status() >= 400 ? (await r.text().catch(() => "")).slice(0, 200) : "");
  });
  await p.goto(B + "/login");
  await p.fill("input[type=email]", email);
  await p.fill("input[type=password]", PW);
  await p.click("button[type=submit]");
  try { await p.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 45000 }); }
  catch (e) { await p.screenshot({ path: `${out}/signin-${who}.png` }); log(who, "sign-in page says:", (await p.locator("main, body").first().innerText()).replace(/\s+/g, " ").slice(0, 400)); throw e; }
  log(who, "signed in at", p.url());
  return p;
}

/** How a person's pictures are doing: size and frames decoded over 4 seconds, plus the health panel. */
async function picture(p, label) {
  const r = await p.evaluate(async () => {
    const vids = [...document.querySelectorAll("[data-testid=lesson-room] video")];
    const before = vids.map((v) => v.getVideoPlaybackQuality?.().totalVideoFrames ?? 0);
    await new Promise((res) => setTimeout(res, 4000));
    return vids.map((v, i) => {
      const tr = v.srcObject?.getVideoTracks?.()[0];
      return { w: v.videoWidth, h: v.videoHeight, frames: (v.getVideoPlaybackQuality?.().totalVideoFrames ?? 0) - before[i], track: tr ? `${tr.readyState}/${tr.muted ? "muted" : "flowing"}` : "none" };
    });
  });
  const health = await p.locator("[data-testid=lesson-health]").innerText().catch(() => "");
  log("CHECK", label, JSON.stringify(r), health ? "| health: " + health.replace(/\s+/g, " ").slice(0, 400) : "");
  await p.screenshot({ path: `${out}/${label}.png` });
  return r;
}

const browser = await chromium.launch({ headless: false, args: flags });
let t;
try {
  t = await person(browser, "teacher@demo.educom.test", "T");
  await t.goto(B + "/online-classes");
  await t.selectOption("#subjectId", { label: "English Language" });
  await t.check('label:has-text("S4 A") input');
  await t.fill("#title", "Automatic video check");
  await t.click('button:has-text("Start now")');
  await t.waitForURL(/online-classes\/[0-9a-f-]{36}/, { timeout: 60000 });
  const room = t.url();
  log("room", room);
  await t.click("[data-testid=join-lesson]");
  await t.waitForSelector("[data-testid=lesson-room]");
  const s = await person(browser, "student@demo.educom.test", "S");
  await s.goto(room);
  await s.click('label:has-text("Normal video")').catch(() => {});
  await s.click("[data-testid=join-lesson]");
  await s.waitForSelector("[data-testid=lesson-room]");
  await s.waitForTimeout(15000);
  await picture(s, "1-camera");
  await picture(t, "1-teacher-view");
  await t.click('button:has-text("Share screen")');
  await t.waitForTimeout(15000);
  await picture(s, "2-screen");
  await t.click('button:has-text("Stop sharing")');
  await t.waitForTimeout(15000);
  await picture(s, "3-camera-again");
  await t.click('button:has-text("Share screen")');
  await t.waitForTimeout(12000);
  await picture(s, "4-screen-again");
  await t.click('button:has-text("Stop sharing")');
  await t.waitForTimeout(12000);
  await picture(s, "5-camera-third");
  await t.click('[role=tab]:has-text("People")').catch(() => {});
  await t.waitForTimeout(1000);
  await picture(t, "6-teacher-people");
} catch (e) {
  log("FAILED", e.message.split("\n")[0]);
} finally {
  try { if (t) { await t.click("text=End the lesson for everyone", { timeout: 5000 }); log("ended the lesson"); } } catch { log("couldn't end the lesson"); }
  writeFileSync(`${out}/log.txt`, lines.join("\n"));
  await browser.close();
}
