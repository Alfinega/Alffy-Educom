import { test } from "node:test";
import assert from "node:assert/strict";
import { KEYS, LOCALES, builtIn, cleanOverrides, dirOf, fromAcceptLanguage, isLocale, translator } from "../src/lib/i18n-dict";
import { NAV_GROUPS } from "../src/lib/nav";

test("every navigation label has all four translations", () => {
  const labels = new Set(NAV_GROUPS.flatMap((g) => [g.label, ...g.items.map((i) => i.label)]));
  for (const l of labels) {
    assert.ok(KEYS.includes(l), `missing ${l}`);
    for (const loc of ["sw", "fr", "lg", "ar"] as const) assert.ok(builtIn(loc, l).trim(), `${loc} ${l}`);
  }
});

test("translator, fallbacks and direction", () => {
  assert.equal(translator("sw")("Fees"), "Ada");
  assert.equal(translator("ar")("Sign out"), "تسجيل الخروج");
  assert.equal(translator("fr")("Not a known line"), "Not a known line");
  assert.equal(translator("en", { sw: { Fees: "x" } })("Fees"), "Fees");
  assert.equal(translator("lg", { lg: { Fees: "Ebisale by'essomero" } })("Fees"), "Ebisale by'essomero");
  assert.equal(translator("lg", { lg: { Fees: "  " } })("Fees"), "Ebisale");
  assert.equal(dirOf("ar"), "rtl");
  assert.equal(dirOf("sw"), "ltr");
  assert.equal(LOCALES.length, 5);
  assert.ok(isLocale("fr") && !isLocale("de"));
});

test("browser language and corrections", () => {
  assert.equal(fromAcceptLanguage("fr-FR,fr;q=0.9,en;q=0.8"), "fr");
  assert.equal(fromAcceptLanguage("de-DE,sw;q=0.5"), "sw");
  assert.equal(fromAcceptLanguage(null), "en");
  assert.ok(cleanOverrides({ sw: { Fees: "Karo" } }).ok);
  assert.equal(cleanOverrides({ de: { Fees: "x" } }).ok, false);
  assert.equal(cleanOverrides({ en: { Fees: "x" } }).ok, false);
  assert.equal(cleanOverrides({ sw: { "Unknown line": "x" } }).ok, false);
  assert.equal(cleanOverrides({ sw: { Fees: "<b>Karo</b>" } }).ok, false);
  const r = cleanOverrides({ sw: { Fees: "  ", Exams: "Mitihani" } });
  assert.deepEqual(r.ok && r.value, { sw: { Exams: "Mitihani" } });
});

test("every line a translated page asks for has drafts", async () => {
  const fs = await import("node:fs");
  for (const f of ["src/app/(app)/portal/page.tsx", "src/app/(site)/login/page.tsx", "src/app/(app)/layout.tsx", "src/app/(site)/layout.tsx", "src/app/(site)/page.tsx", "src/components/school-site.tsx", "src/app/account/page.tsx", "src/app/(site)/features/page.tsx", "src/app/(site)/pricing/page.tsx", "src/app/(site)/download/page.tsx", "src/app/(site)/developers/page.tsx", "src/app/(site)/contact/page.tsx", "src/app/(site)/enquiry/page.tsx"]) {
    const src = fs.readFileSync(f, "utf8");
    for (const m of src.matchAll(/\bt\("((?:[^"\\]|\\.)+)"\)/g)) assert.ok(KEYS.includes(JSON.parse(`"${m[1]}"`)), `${f}: ${m[1]}`);
  }
  for (const v of ["present", "late", "absent", "excused", "unpaid", "partial", "paid", "void"]) assert.ok(KEYS.includes(v), v);
});

test("every line of the home page and site menus has drafts (C-EDU-093)", async () => {
  const { TERM, PEOPLE, OPS, SAFETY, FEES } = await import("../src/app/(site)/home-content");
  const lines = [...TERM.flatMap((x) => [x.title, x.text]), ...PEOPLE.flatMap((p) => [p.who, ...p.does]), ...OPS, ...SAFETY.flatMap((x) => [x.title, x.text]), ...FEES.flat()];
  for (const l of lines) assert.ok(KEYS.includes(l), l);
  const fs = await import("node:fs");
  const layout = fs.readFileSync("src/app/(site)/layout.tsx", "utf8");
  for (const m of layout.matchAll(/(?:label|hint): t\("((?:[^"\\]|\\.)+)"\)/g)) assert.ok(KEYS.includes(m[1]), m[1]);
  for (const k of ["Contact us", "Website by EDUCOM", "Open menu", "Close menu", "Language"]) assert.ok(KEYS.includes(k), k);
});

test("every t(\"...\") line anywhere in the web app has drafts (C-EDU-096)", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const walk = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : /\.(tsx|ts)$/.test(e.name) ? [path.join(d, e.name)] : []);
  const missing: string[] = [];
  for (const f of walk("src")) {
    if (/i18n-(dict|site|pages|app|client-keys)\.ts$/.test(f) || f.endsWith("i18n-client.tsx")) continue;
    for (const m of fs.readFileSync(f, "utf8").matchAll(/\bt\("((?:[^"\\]|\\.)+)"\)/g)) { const k = JSON.parse(`"${m[1]}"`); if (!KEYS.includes(k)) missing.push(`${f}: ${k}`); }
  }
  assert.deepEqual(missing, []);
});

test("the client translation list is current (C-EDU-096)", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const { CLIENT_KEYS } = await import("../src/lib/i18n-client-keys");
  const walk = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : /\.(tsx|ts)$/.test(e.name) ? [path.join(d, e.name)] : []);
  const used = new Set<string>();
  for (const f of walk("src")) {
    if (f.endsWith("i18n-client.tsx")) continue;
    const src = fs.readFileSync(f, "utf8");
    // The Office file messages are also shown by a client component, through the translator it passes in (C-EDU-130).
    if (!/^\s*["']use client["']/.test(src) && !f.endsWith(path.join("office", "notes.ts"))) continue;
    for (const m of src.matchAll(/\bt\("((?:[^"\\]|\\.)+)"\)/g)) used.add(JSON.parse(`"${m[1]}"`));
  }
  const missing = [...used].filter((k) => !CLIENT_KEYS.includes(k));
  assert.deepEqual(missing, [], "run the client-keys script to refresh src/lib/i18n-client-keys.ts");
});

test("messages with values are translated by their English shape (C-EDU-097)", async () => {
  const { tMessage } = await import("../src/lib/i18n-dict");
  const fr = translator("fr", {});
  assert.equal(tMessage(fr, "That stream is full (40). Pick another stream or raise its capacity."), "Cette section est pleine (40). Choisissez-en une autre ou augmentez sa capacité.");
  assert.equal(tMessage(fr, "Student not found."), "Élève introuvable.");
  assert.equal(tMessage(fr, "Something nobody wrote down."), "Something nobody wrote down.");
  assert.equal(tMessage(translator("en", {}), "Student not found."), "Student not found.");
});
