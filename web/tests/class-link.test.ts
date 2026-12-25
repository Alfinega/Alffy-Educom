import { test } from "node:test";
import assert from "node:assert/strict";
import { LessonLink } from "../src/app/(app)/online-classes/[id]/rtc";

/**
 * Cloudflare puts a new picture in the place an earlier one left, and a browser only takes it if that place is
 * open on its side. This stand-in keeps just that rule: a closed place answers "inactive" and brings nothing.
 */
class FakePeer {
  places: { mid: string; direction: string; receiver: { track: object } }[] = [];
  connectionState = "connected";
  answers: string[] = [];
  addEventListener() {}
  getTransceivers() { return this.places; }
  async setRemoteDescription(d: { type: string; sdp: string }) {
    if (d.type === "offer" && !this.places.some((p) => p.mid === d.sdp)) this.places.push({ mid: d.sdp, direction: "recvonly", receiver: { track: {} } });
  }
  async setLocalDescription() {}
  async createOffer() { return { type: "offer", sdp: "offer" }; }
  async createAnswer() { const a = this.places.map((p) => `${p.mid}:${p.direction}`).join(" "); this.answers.push(a); return { type: "answer", sdp: a }; }
  close() {}
}

test("a picture that comes back in a place an earlier one left is asked for, not refused", async () => {
  const peers: FakePeer[] = [];
  (globalThis as { RTCPeerConnection?: unknown }).RTCPeerConnection = class extends FakePeer { constructor() { super(); peers.push(this); } };
  const post = async (b: Record<string, unknown>) => {
    if (b.op === "rtc-session") return { sessionId: "me" };
    if (b.op === "pull") return { offer: { type: "offer", sdp: "2" }, tracks: (b.tracks as { trackName: string }[]).map((t) => ({ trackName: t.trackName, mid: "2" })) };
    return {};
  };
  const link = new LessonLink(post as never, [], () => undefined);
  const screen = (trackName: string) => [{ sessionId: "teacher", trackName, kind: "screen" as const }];
  const [peer] = peers;
  await link.pull(screen("screen-1"));
  assert.equal(peer.answers.at(-1), "2:recvonly");
  await link.unpull(["screen-1"]);
  assert.equal(peer.places[0].direction, "inactive");
  await link.pull(screen("screen-2"));
  assert.equal(peer.answers.at(-1), "2:recvonly", "the place is opened again for the second screen");
  assert.deepEqual([...link.remote.keys()], ["screen-2"]);
});
