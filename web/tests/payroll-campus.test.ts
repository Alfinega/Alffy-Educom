import { test } from "node:test";
import assert from "node:assert/strict";
import { campusTotals } from "../src/lib/payroll-campus";

test("payroll totals per campus add up to the whole run", () => {
  const campuses = [{ id: "m", name: "Main campus" }, { id: "n", name: "Ntinda campus" }];
  const rows = [
    { campusId: "m", gross: 1_000_000, net: 800_000, employer: 100_000 },
    { campusId: "n", gross: 500_000, net: 420_000, employer: 50_000 },
    { campusId: null, gross: 2_000_000, net: 1_500_000, employer: 200_000 },
    { campusId: "m", gross: 600_000, net: 500_000, employer: 60_000 },
  ];
  const t = campusTotals(rows, campuses);
  assert.deepEqual(t.map((x) => [x.name, x.staff]), [["Main campus", 2], ["Ntinda campus", 1], ["Every campus", 1]]);
  assert.equal(t[0].gross, 1_600_000);
  assert.equal(t[0].cost, 1_760_000);
  assert.equal(t.reduce((a, x) => a + x.gross, 0), rows.reduce((a, x) => a + x.gross, 0));
});
