import { test } from "node:test";
import assert from "node:assert/strict";
import { embedUrl, nextProgress, parseVideoUrl, viewState, watchUrl } from "../src/lib/video-rules";

test("video links", () => {
  const ok = (u: string) => { const r = parseVideoUrl(u); return r.ok ? r.source : null; };
  assert.deepEqual(ok("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10"), { provider: "youtube", ref: "dQw4w9WgXcQ" });
  assert.deepEqual(ok("https://youtu.be/dQw4w9WgXcQ"), { provider: "youtube", ref: "dQw4w9WgXcQ" });
  assert.deepEqual(ok("https://youtube.com/shorts/dQw4w9WgXcQ"), { provider: "youtube", ref: "dQw4w9WgXcQ" });
  assert.deepEqual(ok("https://m.youtube.com/watch?v=dQw4w9WgXcQ"), { provider: "youtube", ref: "dQw4w9WgXcQ" });
  assert.deepEqual(ok("https://vimeo.com/76979871"), { provider: "vimeo", ref: "76979871" });
  assert.deepEqual(ok("https://player.vimeo.com/video/76979871"), { provider: "vimeo", ref: "76979871" });
  assert.equal(ok("https://cdn.example.org/lessons/cells.mp4")?.provider, "file");
  assert.equal(ok("http://youtube.com/watch?v=dQw4w9WgXcQ"), null);
  assert.equal(ok("https://youtube.com/watch?v=short"), null);
  assert.equal(ok("https://evil.example/watch?v=dQw4w9WgXcQ"), null);
  assert.equal(ok("https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ"), null);
  assert.equal(ok("javascript:alert(1)"), null);
  assert.equal(ok("https://user:pw@cdn.example.org/a.mp4"), null);
  assert.equal(ok("not a link"), null);
  assert.equal(embedUrl({ provider: "youtube", ref: "dQw4w9WgXcQ" }), "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0");
  assert.equal(watchUrl({ provider: "vimeo", ref: "76979871" }), "https://vimeo.com/76979871");
});

test("progress", () => {
  assert.equal(nextProgress(40, 20), 40);
  assert.equal(nextProgress(40, 55.6), 56);
  assert.equal(nextProgress(0, 150), 100);
  assert.equal(viewState(undefined), "not started");
  assert.equal(viewState({ progress: 50, watchedAt: null }), "started");
  assert.equal(viewState({ progress: 92, watchedAt: null }), "watched");
  assert.equal(viewState({ progress: 0, watchedAt: new Date() }), "watched");
});
