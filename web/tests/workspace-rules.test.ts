import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanContent, emptyContent, markdownToHtml, roleFor, staleSave, textOf, titleRefusal } from "../src/lib/workspace-rules";

test("content is checked per kind", () => {
  assert.deepEqual(cleanContent("doc", { markdown: "Hi" }), { ok: true, content: { markdown: "Hi" } });
  assert.equal(cleanContent("doc", { markdown: "x".repeat(200_001) }).ok, false);
  assert.equal(cleanContent("sheet", { cells: Array.from({ length: 1001 }, () => []) }).ok, false);
  assert.equal(cleanContent("sheet", { cells: [Array(27).fill("")] }).ok, false);
  assert.deepEqual(cleanContent("sheet", { cells: [[1, null, "=A1"]] }), { ok: true, content: { cells: [["1", "", "=A1"]] } });
  assert.equal(cleanContent("slides", { slides: [] }).ok, false);
  assert.deepEqual(cleanContent("slides", { slides: [{ title: "Intro", points: ["a", " ", "b"], layout: "x" }] }), { ok: true, content: { slides: [{ title: "Intro", points: ["a", "b"], layout: "points" }] } });
  assert.equal(cleanContent("slides", { slides: [{ title: "t", points: Array(13).fill("p") }] }).ok, false);
  assert.ok(cleanContent("slides", emptyContent("slides")).ok && cleanContent("sheet", emptyContent("sheet")).ok && cleanContent("doc", emptyContent("doc")).ok);
  assert.match(titleRefusal(" ")!, /name/); assert.equal(titleRefusal("Term plan"), null);
});

test("text for the filter skips formulas", () => {
  assert.equal(textOf("sheet", { cells: [["Name", "=SUM(A1)"], ["Amina", ""]] }), "Name Amina");
  assert.equal(textOf("slides", { slides: [{ title: "T", points: ["a", "b"], layout: "points" }] }), "T a b");
});

test("who may do what", () => {
  const base = { ownerId: "o", userId: "u", trashed: false, shares: [] as { userId: string | null; streamId: string | null; role: "view" | "edit" }[], myStreamId: "s1" };
  assert.equal(roleFor({ ...base, userId: "o" }), "owner");
  assert.equal(roleFor(base), null);
  assert.equal(roleFor({ ...base, shares: [{ userId: "u", streamId: null, role: "view" }] }), "view");
  assert.equal(roleFor({ ...base, shares: [{ userId: null, streamId: "s1", role: "view" }, { userId: "u", streamId: null, role: "edit" }] }), "edit");
  assert.equal(roleFor({ ...base, shares: [{ userId: null, streamId: "s2", role: "edit" }] }), null);
  assert.equal(roleFor({ ...base, trashed: true, shares: [{ userId: "u", streamId: null, role: "edit" }] }), null);
  assert.equal(staleSave(3, 4), true); assert.equal(staleSave(4, 4), false);
});

test("markdown is safe and readable", () => {
  const html = markdownToHtml("# Plan\n\nHello **bold** and *it*\n- one\n- two\n\n1. first\n\n<script>alert(1)</script> [ok](https://example.org) [bad](javascript:alert(1))\n---");
  assert.match(html, /<h2>Plan<\/h2>/);
  assert.match(html, /<strong>bold<\/strong> and <em>it<\/em>/);
  assert.match(html, /<ul>\n<li>one<\/li>\n<li>two<\/li>\n<\/ul>/);
  assert.match(html, /<ol>\n<li>first<\/li>\n<\/ol>/);
  assert.ok(!html.includes("<script>"));
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /<a href="https:\/\/example.org" rel="noopener noreferrer nofollow" target="_blank">ok<\/a>/);
  assert.ok(!/href="javascript/.test(html));
  assert.match(html, /<hr>/);
  assert.ok(!markdownToHtml('[x](https://a.org" onmouseover="alert(1))').includes('" onmouseover'));
});
