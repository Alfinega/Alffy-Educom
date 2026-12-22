import { test } from "node:test";
import assert from "node:assert/strict";
import { change, pct, predictNext, riskOf } from "../src/lib/predict-rules";

test("nothing to go on gives no prediction; one term repeats itself", () => {
  assert.equal(predictNext([]), null);
  assert.deepEqual(predictNext([64]), { predicted: 64, trend: "steady", basis: 1, confidence: "low" });
});

test("a steady learner is predicted to stay about the same", () => {
  const p = predictNext([70, 70, 70])!;
  assert.equal(p.predicted, 70);
  assert.equal(p.trend, "steady");
  assert.equal(p.confidence, "high");
});

test("a rising learner is predicted a little higher, not the full climb", () => {
  const p = predictNext([50, 60, 70])!;
  assert.equal(p.trend, "up");
  assert.equal(p.predicted, 75);
});

test("a falling learner is predicted lower", () => {
  const p = predictNext([80, 70, 60])!;
  assert.equal(p.trend, "down");
  assert.equal(p.predicted, 55);
});

test("only the last four terms count, and predictions stay within 0 to 100", () => {
  assert.equal(predictNext([0, 0, 0, 90, 90, 90, 90])!.predicted, 90);
  assert.ok(predictNext([80, 90, 100])!.predicted <= 100);
  assert.ok(predictNext([20, 10, 0])!.predicted >= 0);
  assert.equal(predictNext([55, 65])!.confidence, "medium");
});

test("risk against the pass mark", () => {
  assert.equal(riskOf(49.9, 50), "at_risk");
  assert.equal(riskOf(52, 50), "borderline");
  assert.equal(riskOf(55, 50), "ok");
});

test("percentages and changes", () => {
  assert.equal(pct(3, 4), 75);
  assert.equal(pct(1, 0), null);
  assert.equal(change(62.4, 60), 2.4);
  assert.equal(change(null, 60), null);
});
