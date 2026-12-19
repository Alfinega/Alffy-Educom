import { test } from "node:test";
import assert from "node:assert/strict";
import * as c from "../src/lib/e2e/crypto";

test("identity lock and unlock with a passcode", async () => {
  const id = await c.newKeyPair();
  const locked = await c.lockPrivate(id.privateKey, "correct horse battery");
  assert.ok(c.isLocked(locked));
  await assert.rejects(() => c.unlockPrivate(locked, "wrong passcode here"), /wrong passcode/);
  await assert.rejects(() => c.lockPrivate(id.privateKey, "short"), /at least 10/);
  const back = await c.unlockPrivate(locked, "correct horse battery");
  assert.equal(back.extractable, false);
});

test("conversation key reaches members and safeguarding, nobody else", async () => {
  const alice = await c.newKeyPair(), bob = await c.newKeyPair(), school = await c.newKeyPair(), eve = await c.newKeyPair();
  const key = c.newConversationKey();
  const toBob = await c.wrapTo(key, bob.publicKey), toSchool = await c.wrapTo(key, school.publicKey);
  assert.ok(c.isWrapped(toBob));
  assert.deepEqual(await c.unwrapWith(toBob, bob.privateKey), key);
  assert.deepEqual(await c.unwrapWith(toSchool, school.privateKey), key);
  await assert.rejects(() => c.unwrapWith(toBob, eve.privateKey));
  const msg = await c.sealText(key, "conv-1", 1, "See you at 3 ✓");
  assert.ok(c.isSealed(msg));
  assert.equal(await c.openText(key, "conv-1", 1, msg), "See you at 3 ✓");
  // Bound to its conversation and version: moving a message elsewhere makes it unreadable.
  await assert.rejects(() => c.openText(key, "conv-2", 1, msg));
  await assert.rejects(() => c.openText(key, "conv-1", 2, msg));
  void alice;
});

test("safeguarding key wrapped to a holder and to the platform key", async () => {
  const school = await c.newKeyPair(), lead = await c.newKeyPair(), platform = await c.newKeyPair();
  const raw = await c.privateBytes(school.privateKey);
  const forLead = await c.wrapTo(raw, lead.publicKey);
  const forPlatform = await c.wrapTo(raw, platform.publicKey);
  const key = c.newConversationKey();
  const w = await c.wrapTo(key, school.publicKey);
  for (const [wrap, holder] of [[forLead, lead], [forPlatform, platform]] as const) {
    const schoolPriv = await c.privateFromBytes(await c.unwrapWith(wrap, holder.privateKey));
    assert.deepEqual(await c.unwrapWith(w, schoolPriv), key);
  }
  assert.equal((await c.fingerprint(school.publicKey)).length, 16);
  assert.equal(c.isSpki(school.publicKey), true);
  assert.equal(c.isSealed({ v: 1, iv: "x", ct: "<script>" }), false);
});
