import { test } from "node:test";
import assert from "node:assert/strict";
import { breakoutProblem, mayVideo, maySpeak, messageVisible, roomNames, sameRoom, splitIntoRooms } from "../src/lib/breakout-rules";

test("splits people evenly between rooms", () => {
  const ids = Array.from({ length: 11 }, (_, i) => `u${i}`);
  let seed = 7;
  const rng = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const m = splitIntoRooms(ids, 3, rng);
  assert.equal(m.size, 11);
  const counts = [1, 2, 3].map((r) => [...m.values()].filter((x) => x === r).length);
  assert.deepEqual(counts.sort(), [3, 4, 4]);
  assert.ok([...m.values()].every((r) => r >= 1 && r <= 3));
});

test("breakout settings", () => {
  assert.equal(breakoutProblem(3, 10), null);
  assert.match(breakoutProblem(1, 10)!, /2 to 20/);
  assert.match(breakoutProblem(21, 30)!, /2 to 20/);
  assert.match(breakoutProblem(2, 0)!, /no one/);
  assert.match(breakoutProblem(5, 3)!, /only 3 people/);
  assert.deepEqual(roomNames(2), ["Room 1", "Room 2"]);
});

test("who hears whom", () => {
  assert.equal(sameRoom({ room: 1 }, { room: 2 }, false), true);
  assert.equal(sameRoom({ room: 1 }, { room: 2 }, true), false);
  assert.equal(sameRoom({ room: 2 }, { room: 2 }, true), true);
  assert.equal(sameRoom({ room: null }, { room: null }, true), true);
  assert.equal(sameRoom({ room: null }, { room: 1 }, true), false);
});

test("who may speak and send video", () => {
  const lesson = { audience: "streams", openMic: false, breakoutsOpen: false };
  const student = { role: "student", canSpeak: false, room: null };
  assert.equal(maySpeak(student, lesson), false);
  assert.equal(maySpeak({ ...student, canSpeak: true }, lesson), true);
  assert.equal(maySpeak(student, { ...lesson, openMic: true }), true);
  assert.equal(maySpeak({ ...student, room: 2 }, { ...lesson, breakoutsOpen: true }), true);
  assert.equal(maySpeak({ ...student, room: null }, { ...lesson, breakoutsOpen: true }), false);
  assert.equal(maySpeak({ role: "staff", canSpeak: false, room: null }, { ...lesson, audience: "staff" }), true);
  assert.equal(maySpeak({ role: "staff", canSpeak: false, room: null }, { ...lesson, audience: "school" }), false);
  assert.equal(mayVideo({ role: "student" }, lesson), false);
  assert.equal(mayVideo({ role: "staff" }, { audience: "staff" }), true);
  assert.equal(mayVideo({ role: "staff" }, { audience: "school" }), false);
  assert.equal(mayVideo({ role: "host" }, lesson), true);
});

test("which messages show", () => {
  assert.equal(messageVisible(null, null, false), true);
  assert.equal(messageVisible(2, null, false), false); // a closed room's chat stays with that room
  assert.equal(messageVisible(2, 2, true), true);
  assert.equal(messageVisible(2, 1, true), false);
  assert.equal(messageVisible(null, 1, true), false);
  assert.equal(messageVisible(0, 3, true), true);
  assert.equal(messageVisible(0, null, false), true);
});
