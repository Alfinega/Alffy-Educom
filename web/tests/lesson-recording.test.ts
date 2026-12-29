import test from "node:test";
import assert from "node:assert/strict";
import { looksLikeVideo, piecesFor, platformSwitch, readRange, recordingNow, recordingSetting } from "../src/lib/recording-rules";

const r2 = { R2_ACCOUNT_ID: "a", R2_ACCESS_KEY_ID: "k", R2_SECRET_ACCESS_KEY: "s" };
test("recording is off unless EDUCOM says on AND there is private storage of its own", () => {
  assert.equal(platformSwitch({}).on, false);
  assert.equal(platformSwitch({ LESSON_RECORDING: "on" }).on, false);
  assert.equal(platformSwitch({ LESSON_RECORDING: "on", ...r2 }).on, false);
  assert.equal(platformSwitch({ ...r2, R2_RECORDINGS_BUCKET: "rec" }).on, false);
  assert.equal(platformSwitch({ LESSON_RECORDING: "true", ...r2, R2_RECORDINGS_BUCKET: "rec" }).on, false);
  assert.equal(platformSwitch({ LESSON_RECORDING: "on", ...r2, R2_RECORDINGS_BUCKET: "rec" }).on, true);
  // The public bucket for the installers is refused, by its usual name and by its set one.
  assert.equal(platformSwitch({ LESSON_RECORDING: "on", ...r2, R2_RECORDINGS_BUCKET: "educom" }).on, false);
  assert.equal(platformSwitch({ LESSON_RECORDING: "on", ...r2, R2_BUCKET: "files", R2_RECORDINGS_BUCKET: "files" }).on, false);
  // The test folder never counts on Vercel.
  assert.equal(platformSwitch({ LESSON_RECORDING: "on", RECORDINGS_DIR: "/tmp/x", VERCEL: "1" }).on, false);
});
test("a school that has set nothing is off, and odd values fall back to 30 days", () => {
  assert.deepEqual(recordingSetting(undefined), { on: false, keepDays: 30 });
  assert.deepEqual(recordingSetting({ on: true, keepDays: 9999 }), { on: true, keepDays: 30 });
  assert.deepEqual(recordingSetting({ on: true, keepDays: 7 }), { on: true, keepDays: 7 });
});
test("the notice shows while pieces keep coming", () => {
  const now = Date.now(), at = (ms: number) => ({ endedAt: null, deletedAt: null, lastPartAt: new Date(now - ms) });
  assert.equal(recordingNow(at(5000), now), true);
  assert.equal(recordingNow(at(61_000), now), false);
  assert.equal(recordingNow({ ...at(0), endedAt: new Date() }, now), false);
});
test("only video files are taken", () => {
  assert.equal(looksLikeVideo(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1]), "video/webm"), true);
  assert.equal(looksLikeVideo(new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70]), "video/mp4"), true);
  assert.equal(looksLikeVideo(new TextEncoder().encode("<script>"), "video/webm"), false);
});
test("a player's byte ranges are cut from the right pieces", () => {
  const parts = [{ seq: 0, bytes: 10 }, { seq: 1, bytes: 5 }, { seq: 2, bytes: 10 }];
  assert.equal(readRange(null, 25), null);
  assert.deepEqual(readRange("bytes=0-", 25), { from: 0, to: 24 });
  assert.deepEqual(readRange("bytes=-4", 25), { from: 21, to: 24 });
  assert.deepEqual(readRange("bytes=5-999", 25), { from: 5, to: 24 });
  assert.equal(readRange("bytes=25-", 25), "bad");
  assert.deepEqual(piecesFor(parts, 8, 15), [{ seq: 0, from: 8, to: 9 }, { seq: 1, from: 0, to: 4 }, { seq: 2, from: 0, to: 0 }]);
  const all = Buffer.from(Array.from({ length: 25 }, (_, i) => i));
  const cut = [all.subarray(0, 10), all.subarray(10, 15), all.subarray(15)];
  for (let a = 0; a < 25; a++) for (let b = a; b < 25; b++)
    assert.deepEqual(Buffer.concat(piecesFor(parts, a, b).map((p) => cut[p.seq].subarray(p.from, p.to + 1))), all.subarray(a, b + 1));
});
