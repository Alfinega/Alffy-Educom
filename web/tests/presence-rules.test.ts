import { test } from "node:test";
import assert from "node:assert/strict";
import { isTyping, pushEndpointOk, receiptsShared, seenBy, visibleOnline } from "../src/lib/presence-rules";

const now = new Date("2026-12-22T12:00:00Z");
const p = (min: number | null, showOnline = true, readReceipts = true) => ({ lastSeenAt: min === null ? null : new Date(now.getTime() - min * 60_000), showOnline, readReceipts });

test("online status: two minutes, and only while both share it", () => {
  assert.ok(visibleOnline(p(0), p(1), now));
  assert.ok(!visibleOnline(p(0), p(3), now));
  assert.ok(!visibleOnline(p(0), p(1, false), now));
  assert.ok(!visibleOnline(p(0, false), p(1), now));
  assert.ok(visibleOnline(null, p(1), now));
  assert.ok(!visibleOnline(p(0), p(null), now));
});

test("read receipts and typing", () => {
  assert.ok(receiptsShared(p(0), p(0)) && !receiptsShared(p(0, true, false), p(0)) && !receiptsShared(p(0), p(0, true, false)));
  const mine = new Date(now.getTime() - 60_000);
  assert.deepEqual(seenBy(mine, [
    { userId: "a", lastReadAt: now, shared: true },
    { userId: "b", lastReadAt: new Date(now.getTime() - 120_000), shared: true },
    { userId: "c", lastReadAt: now, shared: false },
  ]), ["a"]);
  assert.deepEqual(seenBy(null, [{ userId: "a", lastReadAt: now, shared: true }]), []);
  assert.ok(isTyping(new Date(now.getTime() + 1000), now) && !isTyping(new Date(now.getTime() - 1), now) && !isTyping(null, now));
});

test("push subscriptions only to the browsers' push services", () => {
  assert.ok(pushEndpointOk("https://fcm.googleapis.com/fcm/send/abc"));
  assert.ok(pushEndpointOk("https://updates.push.services.mozilla.com/wpush/v2/abc"));
  assert.ok(pushEndpointOk("https://web.push.apple.com/QH4"));
  assert.ok(pushEndpointOk("https://wns2-par02p.notify.windows.com/w/?token=x"));
  assert.ok(!pushEndpointOk("https://evil.example/fcm.googleapis.com"));
  assert.ok(!pushEndpointOk("http://fcm.googleapis.com/x"));
  assert.ok(!pushEndpointOk("https://fcm.googleapis.com:8443/x"));
  assert.ok(!pushEndpointOk("https://169.254.169.254/latest"));
});
