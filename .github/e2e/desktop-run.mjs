// Runs the desktop test build, collects the app's messages, takes screenshots, and decides pass or fail.
// The same on Linux (inside xvfb-run), macOS and Windows.  Usage: node .github/e2e/desktop-run.mjs
import { spawn, execSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdirSync, writeFileSync, existsSync } from "node:fs";

const out = "e2e-out"; mkdirSync(out, { recursive: true });
const lines = [];
createServer((req, res) => {
  const m = new URL(req.url, "http://x").searchParams.get("m") ?? "";
  lines.push(m); console.log("APP:", m);
  res.writeHead(204, { "Access-Control-Allow-Origin": "*" }); res.end();
}).listen(8765, "127.0.0.1");

const exe = `desktop/src-tauri/target/release/educom-desktop${process.platform === "win32" ? ".exe" : ""}`;
if (!existsSync(exe)) throw new Error(`No app at ${exe}`);
const app = spawn(exe, [], { stdio: "inherit" });
const shot = (t) => {
  try {
    if (process.platform === "linux") execSync(`import -window root ${out}/screen-${t}.png`);
    else if (process.platform === "darwin") execSync(`screencapture -x ${out}/screen-${t}.png`);
    else execSync(`powershell -NoProfile -Command "Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $b=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds; $i=New-Object System.Drawing.Bitmap $b.Width,$b.Height; [System.Drawing.Graphics]::FromImage($i).CopyFromScreen($b.Location,[System.Drawing.Point]::Empty,$b.Size); $i.Save('${out}/screen-${t}.png')"`);
  } catch (e) { console.log(`screenshot ${t} failed: ${e.message.split("\n")[0]}`); }
};
const wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
let last = 0;
let exited = null;
app.on("exit", (code, signal) => { exited = `code ${code} signal ${signal}`; console.log(`APP EXITED: ${exited}`); });
for (const t of [30, 45, 50, 65, 70, 85, 90, 100, 110, 125, 135]) { await wait(t - last); last = t; shot(t); }
app.kill();
writeFileSync(`${out}/app.log`, lines.join("\n"));

const fails = lines.filter((l) => l.startsWith("FAIL"));
const windows = lines.filter((l) => l.startsWith("windows "));
if (windows.some((l) => /\bweb-/.test(l))) fails.push("a feature opened its own window: " + windows.join(" / "));
if (!windows.length) fails.push("couldn't list the app's windows");
if (!lines.some((l) => l.startsWith("shown"))) fails.push("no feature showed");
// The camera step: the app must stay open, and the page must get past the permission check.
// Test machines have no camera, so "no camera found" is fine; "not allowed" means the app refused it.
if (exited) fails.push(`the app closed by itself (${exited})`);
const gum = lines.filter((l) => l.startsWith("gum: ")).pop();
console.log(`camera result: ${gum ?? "none"}`);
if (!gum || gum === "gum: asking" || gum === "gum: waiting") fails.push("the camera page never answered");
else if (/NotAllowedError|SecurityError/.test(gum)) fails.push(`the app refused the camera: ${gum}`);
console.log(fails.length ? `FAILED:\n- ${fails.join("\n- ")}` : "PASSED: features open inside the main window, camera check passed");
process.exit(fails.length ? 1 : 0);
