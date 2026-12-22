import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanContent, emptyContent, textOf, isColour } from "../src/lib/workspace-rules";
import { sandboxDoc, guardClose, RUN_CSP } from "../src/lib/code-run";
import { designSvg, shapeSvg } from "../src/lib/design-svg";

test("code files: languages, parts and limits", () => {
  assert.ok(cleanContent("code", emptyContent("code")).ok);
  assert.equal(cleanContent("code", { lang: "python", html: "", css: "", js: "" }).ok, false);
  assert.equal(cleanContent("code", { lang: "js", js: 5 }).ok, false);
  assert.equal(cleanContent("code", { lang: "js", js: "x".repeat(100_001) }).ok, false);
  const r = cleanContent("code", { lang: "js", js: "console.log(1)", extra: "dropped" });
  assert.deepEqual(r.ok && r.content, { lang: "js", html: "", css: "", js: "console.log(1)" });
  assert.match(textOf("code", { html: "<p>hi</p>", css: "a{}", js: "x" }), /hi/);
});

test("sandbox page: no network, closing tags guarded, token in place", () => {
  const doc = sandboxDoc({ lang: "web", html: "<p>x</p>", css: "</style><script>alert(1)</script>", js: "var s='</script><img>'" }, "tok123");
  assert.ok(doc.includes(RUN_CSP));
  assert.ok(RUN_CSP.includes("connect-src 'none'") && RUN_CSP.includes("default-src 'none'"));
  assert.ok(doc.includes('"tok123"'));
  assert.ok(!doc.includes("</style><script>alert"));
  assert.ok(!doc.includes("'</script><img>'"));
  assert.equal(guardClose("a</SCRIPT>b", "script"), "a<\\/SCRIPT>b");
  const js = sandboxDoc({ lang: "js", html: "<h1>ignored</h1>", css: "", js: "1" }, "t");
  assert.ok(!js.includes("ignored"));
});

test("design files: shapes, colours, limits and safe SVG", () => {
  assert.ok(cleanContent("design", emptyContent("design")).ok);
  assert.equal(cleanContent("design", { width: 50, height: 500, background: "#fff", shapes: [] }).ok, false);
  assert.equal(cleanContent("design", { width: 500, height: 500, background: "red", shapes: [] }).ok, false);
  assert.equal(cleanContent("design", { width: 500, height: 500, background: "#fff", shapes: [{ type: "image" }] }).ok, false);
  assert.equal(cleanContent("design", { width: 500, height: 500, background: "#fff", shapes: [{ type: "rect", fill: "url(javascript:x)" }] }).ok, false);
  assert.equal(cleanContent("design", { width: 500, height: 500, background: "#fff", shapes: Array(301).fill({ type: "rect" }) }).ok, false);
  const r = cleanContent("design", { width: 500, height: 400, background: "#ffffff", shapes: [{ id: "a", type: "text", x: 10, y: 10, w: 100, h: 40, fill: "#112233", text: "<b>Hi</b>\nthere", fontSize: 20, onclick: "x" }, { type: "rect", x: "bad", w: 1e9, fill: "#abc" }] });
  assert.ok(r.ok);
  const d = r.ok ? (r.content as never) : null!;
  const svg = designSvg(d);
  assert.ok(svg.includes("&lt;b&gt;Hi&lt;/b&gt;") && !svg.includes("<b>"));
  assert.ok(!svg.includes("onclick"));
  assert.ok(svg.includes('width="8000"'));
  assert.equal(textOf("design", d), "<b>Hi</b>\nthere");
  assert.ok(isColour("#a1b2c3") && !isColour("#ggg") && isColour("none"));
  assert.match(shapeSvg({ id: "l", type: "line", x: 0, y: 0, w: 10, h: 10, fill: "#000000", stroke: "none", strokeWidth: 0, rotation: 0, text: "", fontSize: 12, bold: false }), /stroke="#000000" stroke-width="1"/);
});
