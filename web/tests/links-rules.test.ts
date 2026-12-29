import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanLinkSettings, cleanPath, driveName, googleAppId, linkRefusal, protectedPath, repoOk, saveFormats, type LinkSettings } from "../src/lib/office/links-rules";

const base = { provider: "google" as const, configured: true, settings: cleanLinkSettings(undefined), audience: "staff" as const };

test("until a school changes it, staff may link and students may not", () => {
  assert.deepEqual(cleanLinkSettings(undefined), { google: { staff: true, students: false }, github: { staff: true, students: false } });
  assert.equal(linkRefusal(base), null);
  assert.match(linkRefusal({ ...base, audience: "student", age: 17 })!, /hasn't turned on Google Drive linking for students/);
  assert.deepEqual(cleanLinkSettings({ github: { staff: false } }).github, { staff: false, students: false });
});

test("nothing works without EDUCOM's keys, in a support session, or for parents", () => {
  assert.match(linkRefusal({ ...base, configured: false })!, /isn't switched on for EDUCOM yet/);
  assert.match(linkRefusal({ ...base, support: true })!, /support session/);
  assert.match(linkRefusal({ ...base, audience: null })!, /staff and students/);
});

test("a student needs the school's yes, a birth date, 13 years, and records that may leave Uganda", () => {
  const on: LinkSettings = { google: { staff: true, students: true }, github: { staff: true, students: true } }, s = { ...base, settings: on, audience: "student" as const };
  assert.equal(linkRefusal({ ...s, age: 13 }), null);
  assert.match(linkRefusal({ ...s, age: 12 })!, /aged 13 and over/);
  assert.match(linkRefusal({ ...s, age: null })!, /date of birth/);
  assert.match(linkRefusal({ ...s, age: 15, crossBorderRefused: true })!, /outside Uganda/);
});

test("repository names and paths can't climb out or reach .git", () => {
  for (const r of ["kid/notes", "Alfinega/Alffy-Educom", "a/b.c_d"]) assert.ok(repoOk(r), r);
  for (const r of ["kid", "kid/notes/x", "../x", "kid/..", "kid/.", "-a/b", "kid/no tes", "kid/a?b", ""]) assert.ok(!repoOk(r), r);
  assert.equal(cleanPath(" /plans//week 1/ "), "plans/week 1");
  assert.equal(cleanPath("a\\b"), "a/b");
  assert.equal(cleanPath(""), "");
  for (const p of ["../x", "a/../b", "a/./b", ".git/config", "a/.GIT/x", "a\u0000b", "x".repeat(201)]) assert.equal(cleanPath(p), null, p);
  assert.ok(protectedPath(".github/workflows/x.yml") && protectedPath(".GitHub") && !protectedPath("docs/.github-notes"));
});

test("spreadsheets only ever leave as Excel, and code as its own kind", () => {
  assert.deepEqual(saveFormats("google", "sheet", {}), ["xlsx"]);
  assert.deepEqual(saveFormats("github", "sheet", {}), ["xlsx"]);
  assert.equal(saveFormats("google", "doc", {})[0], "docx");
  assert.equal(saveFormats("github", "doc", {})[0], "md");
  assert.deepEqual(saveFormats("github", "code", { lang: "js" }), ["js"]);
  assert.deepEqual(saveFormats("github", "code", { lang: "html" }), ["html"]);
});

test("Google's own files get the ending EDUCOM opens them by", () => {
  assert.equal(driveName("Lesson plan", "application/vnd.google-apps.document"), "Lesson plan.docx");
  assert.equal(driveName("Marks.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"), "Marks.xlsx");
  assert.equal(driveName("photo.png", "image/png"), "photo.png");
  assert.equal(googleAppId("123456789-abc.apps.googleusercontent.com"), "123456789");
  assert.equal(googleAppId("not-a-client-id"), "");
});
