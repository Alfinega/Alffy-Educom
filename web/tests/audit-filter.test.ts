import { test } from "node:test";
import assert from "node:assert/strict";
import { auditQuery, kampalaDay, likeText, parseAuditFilter } from "../src/lib/audit-filter";

test("a Kampala day starts at 21:00 UTC the day before", () => {
  assert.equal(kampalaDay("2026-12-22")?.toISOString(), "2026-12-21T21:00:00.000Z");
  assert.equal(kampalaDay("22/12/2026"), undefined);
});

test("the To day is included in full", () => {
  const f = parseAuditFilter({ from: "2026-12-01", to: "2026-12-22" });
  assert.equal(f.from?.toISOString(), "2026-11-30T21:00:00.000Z");
  assert.equal(f.to?.toISOString(), "2026-12-22T21:00:00.000Z");
});

test("bad values are dropped, not passed to the database", () => {
  const f = parseAuditFilter({ user: "not-an-id", action: "fees'; drop", entity: "a b", page: "-4" });
  assert.equal(f.user, undefined);
  assert.equal(f.action, undefined);
  assert.equal(f.entity, undefined);
  assert.equal(f.page, 1);
  assert.equal(parseAuditFilter({ user: "system" }).user, "system");
  assert.equal(parseAuditFilter({ action: "fees." }).action, "fees.");
  assert.equal(parseAuditFilter({ page: "99999" }).page, 1000);
});

test("words are searched literally", () => {
  assert.equal(likeText("50%_off"), "%50\\%\\_off%");
});

test("links keep the filter and change the page", () => {
  assert.equal(auditQuery({ action: "fees.", q: "Okello", page: "3", junk: "x" }, { page: 4 }), "action=fees.&q=Okello&page=4");
});
