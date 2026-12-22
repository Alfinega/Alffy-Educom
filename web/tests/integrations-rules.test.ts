import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { eventsFor, govDecisionProblem, govRequestProblem, isPrivateIp, retryAt, sign, urlProblem } from "../src/lib/integrations-rules";

test("webhook addresses: https to public hosts only", () => {
  assert.equal(urlProblem("https://hooks.example.com/educom"), null);
  assert.match(urlProblem("http://hooks.example.com")!, /https/);
  assert.match(urlProblem("https://localhost/x")!, /private/);
  assert.match(urlProblem("https://10.1.2.3/x")!, /private/);
  assert.match(urlProblem("https://[::1]/x")!, /private/);
  assert.match(urlProblem("https://user:pw@example.com")!, /password/);
  assert.match(urlProblem("https://example.com:8443/x")!, /port/);
  assert.match(urlProblem("not a url")!, /full address/);
  assert.ok(isPrivateIp("192.168.1.9") && isPrivateIp("169.254.169.254") && isPrivateIp("::ffff:10.0.0.1") && isPrivateIp("fd00::1"));
  assert.ok(!isPrivateIp("41.210.1.1") && !isPrivateIp("2001:4860::8888"));
});

test("signatures, retries and events by scope", () => {
  const h = sign("s3cret", '{"a":1}', 1700000000);
  assert.equal(h, `t=1700000000,v1=${createHmac("sha256", "s3cret").update('1700000000.{"a":1}').digest("hex")}`);
  const now = new Date("2026-12-22T10:00:00Z");
  assert.equal(retryAt(1, now)!.toISOString(), "2026-12-22T10:01:00.000Z");
  assert.equal(retryAt(6, now)!.toISOString(), "2026-12-23T10:00:00.000Z");
  assert.equal(retryAt(7, now), null);
  assert.deepEqual(eventsFor(["students:read", "fees:read"]), ["student.enrolled", "payment.cleared"]);
});

test("government requests: legal basis, scope, gag needs an order, a second person decides", () => {
  const base = { kind: "records", schoolId: "s", fields: ["name"], tellSchool: true, legalBasis: "Court order 12 of 2026, High Court Kampala" };
  assert.equal(govRequestProblem(base), null);
  assert.match(govRequestProblem({ ...base, legalBasis: "asked" })!, /law/);
  assert.match(govRequestProblem({ ...base, schoolId: null })!, /school/);
  assert.match(govRequestProblem({ ...base, fields: ["nin"] })!, /list/);
  assert.match(govRequestProblem({ ...base, tellSchool: false })!, /court order/);
  assert.equal(govRequestProblem({ ...base, kind: "statistics", schoolId: null, fields: [] }), null);
  assert.match(govDecisionProblem({ status: "received", receivedBy: "a" }, "a")!, /other/);
  assert.equal(govDecisionProblem({ status: "received", receivedBy: "a" }, "b"), null);
  assert.match(govDecisionProblem({ status: "approved", receivedBy: "a" }, "b")!, /already/);
});
