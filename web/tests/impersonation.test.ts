import { test } from "node:test";
import assert from "node:assert/strict";
import { approvalProblem, blockedWhileImpersonating, canRequest, effectiveStatus, startProblem, targetProblem } from "../src/lib/impersonation-rules";

const now = new Date("2026-12-13T10:00:00Z");
const later = new Date("2026-12-13T12:00:00Z"), earlier = new Date("2026-12-13T09:00:00Z");

test("only System Admins and System Masters can ask", () => {
  assert.ok(canRequest("system_master") && canRequest("system_admin"));
  assert.ok(!canRequest("system_operator") && !canRequest(null), "operators and Institution Admins can't");
});

test("targets: no self, no EDUCOM staff, no deleted accounts", () => {
  assert.match(targetProblem("a", { id: "a", systemRole: null, deletedAt: null })!, /yourself/);
  assert.match(targetProblem("a", { id: "b", systemRole: "system_operator", deletedAt: null })!, /staff/);
  assert.ok(targetProblem("a", { id: "b", systemRole: null, deletedAt: earlier }));
  assert.ok(targetProblem("a", undefined));
  assert.equal(targetProblem("a", { id: "b", systemRole: null, deletedAt: null }), null);
});

test("two people approve, and one of them is a System Master", () => {
  const master = { id: "m", systemRole: "system_master" as const }, admin = { id: "a", systemRole: "system_admin" as const }, admin2 = { id: "a2", systemRole: "system_admin" as const };
  assert.equal(approvalProblem(master, admin), null);
  assert.equal(approvalProblem(admin, master), null);
  assert.match(approvalProblem(admin2, admin)!, /System Master/);
  assert.match(approvalProblem(master, master)!, /second person/);
  assert.ok(approvalProblem({ id: "o", systemRole: "system_operator" }, admin));
  assert.ok(approvalProblem({ id: "x", systemRole: null }, admin));
});

test("time limits: requests lapse and sessions end", () => {
  assert.equal(effectiveStatus({ status: "pending", validUntil: earlier, endsAt: null }, now), "expired");
  assert.equal(effectiveStatus({ status: "approved", validUntil: later, endsAt: null }, now), "approved");
  assert.equal(effectiveStatus({ status: "active", validUntil: later, endsAt: earlier }, now), "ended");
  assert.equal(effectiveStatus({ status: "active", validUntil: earlier, endsAt: later }, now), "active");
});

test("only the requester starts an approved request, once", () => {
  const r = { requestedBy: "a", status: "approved", validUntil: later, endsAt: null };
  assert.equal(startProblem(r, "a", now), null);
  assert.match(startProblem(r, "m", now)!, /Only the person/);
  assert.match(startProblem({ ...r, status: "pending" }, "a", now)!, /second approval/);
  assert.match(startProblem({ ...r, status: "active" }, "a", now)!, /already/);
  assert.match(startProblem({ ...r, validUntil: earlier }, "a", now)!, /lapsed/);
});

test("credentials, sessions and API keys are locked during a support session", () => {
  for (const p of ["/change-password", "/two-factor/disable", "/two-factor/enable", "/api-key/create", "/change-email", "/update-user", "/revoke-sessions", "/revoke-other-sessions", "/educom/impersonation/start"])
    assert.ok(blockedWhileImpersonating(p), p);
  for (const p of ["/get-session", "/sign-out", "/educom/impersonation/stop", "/sign-in/email"]) assert.ok(!blockedWhileImpersonating(p), p);
});

test("a support session can't add, rename or remove the person's passkeys, but passkey sign-in itself isn't affected", () => {
  for (const p of ["/passkey/generate-register-options", "/passkey/verify-registration", "/passkey/delete-passkey", "/passkey/update-passkey"]) assert.ok(blockedWhileImpersonating(p), p);
  for (const p of ["/passkey/generate-authenticate-options", "/passkey/verify-authentication", "/passkey/list-user-passkeys"]) assert.ok(!blockedWhileImpersonating(p), p);
});
