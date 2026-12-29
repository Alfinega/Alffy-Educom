import assert from "node:assert/strict";
import { test } from "node:test";
import { readLevels, readLibraryVideo } from "../src/lib/video-library-rules";

const v = { title: "Osmosis", description: "", url: "https://youtu.be/abcdefghijk", subject: "Biology", levels: "s1, S 2", topic: "Cells", credit: "EDUCOM", rights: "Made by EDUCOM in January", published: true };
test("a library video needs a link, a subject, classes, a maker and a reason it may be used", () => {
  const r = readLibraryVideo(v);
  assert.ok(r.ok && r.value.source.ref === "abcdefghijk" && r.value.levels.join() === "S1,S2");
  for (const bad of [{ title: " " }, { url: "http://x.test/a.mp4" }, { url: "javascript:alert(1)" }, { url: "https://example.com/page" }, { subject: "" }, { levels: " , " }, { levels: "x".repeat(13) }, { credit: "" }, { rights: "ok" }]) assert.equal(readLibraryVideo({ ...v, ...bad }).ok, false, JSON.stringify(bad));
});
test("classes are read however they are typed", () => { assert.deepEqual(readLevels("S1; s1\nP7,,"), ["S1", "P7"]); });
