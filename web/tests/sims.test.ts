import { test } from "node:test";
import assert from "node:assert/strict";
import { SIMS, activityRefusal, cleanParams, responseRefusal, runSim, simOf } from "../src/lib/sims";

const out = (key: string, p: Record<string, unknown>) => Object.fromEntries(runSim(key, p)!.outputs.map((o) => [o.key, o.value ?? o.text]));

test("pendulum: a 1 m pendulum on Earth swings in about 2 s", () => {
  const r = out("pendulum", { length: 1, gravity: 9.81, angle: 10 });
  assert.equal(r.period, 2.006);
  assert.ok(Math.abs((r.frequency as number) - 0.498) < 0.001);
  assert.ok((out("pendulum", { length: 4 }).period as number) > 4);
});

test("projectile: 45 degrees gives the longest flat range", () => {
  const r45 = out("projectile", { speed: 20, angle: 45, height: 0, gravity: 9.81 });
  const r30 = out("projectile", { speed: 20, angle: 30, height: 0, gravity: 9.81 });
  assert.equal(r45.range, 40.775); // v²/g
  assert.ok((r45.range as number) > (r30.range as number));
  assert.equal(r45.maxHeight, 10.194);
  assert.ok((out("projectile", { speed: 20, angle: 45, height: 10 }).range as number) > (r45.range as number));
});

test("circuit: series adds, parallel shares the voltage", () => {
  const s = out("circuit", { voltage: 12, r1: 100, r2: 200, parallel: 0 });
  assert.equal(s.resistance, 300); assert.equal(s.current, 0.04); assert.equal(s.power, 0.48);
  const p = out("circuit", { voltage: 12, r1: 100, r2: 200, parallel: 1 });
  assert.equal(p.resistance, 66.667); assert.equal(p.i1, 0.12); assert.equal(p.i2, 0.06); assert.equal(p.current, 0.18);
});

test("waves and ideal gas", () => {
  assert.equal(out("waves", { frequency: 2, wavelength: 1.5 }).speed, 3);
  const g = out("gas", { moles: 1, temperature: 273.15, volume: 22.4 });
  assert.ok(Math.abs((g.pressure as number) - 101.4) < 0.2);
  assert.ok(Math.abs((g.atm as number) - 1) < 0.01);
});

test("lens: real and virtual images, and the focal point", () => {
  const real = out("lens", { focal: 10, object: 30 });
  assert.equal(real.image, 15); assert.equal(real.magnification, 0.5); assert.match(real.kind as string, /Real.*smaller/);
  const virt = out("lens", { focal: 10, object: 5 });
  assert.equal(virt.image, -10); assert.equal(virt.magnification, 2); assert.match(virt.kind as string, /Virtual.*upright.*bigger/);
  assert.match(out("lens", { focal: 10, object: 10 }).image as string, /infinity/);
  assert.match(out("lens", { focal: -10, object: 30 }).kind as string, /Virtual.*smaller/);
});

test("settings are kept in range and defaults fill gaps", () => {
  const sim = simOf("projectile")!;
  assert.deepEqual(cleanParams(sim, { speed: 500, angle: -5, junk: 1 }), { speed: 100, angle: 1, height: 0, gravity: 9.81 });
  assert.equal(cleanParams(simOf("circuit")!, { parallel: 0.5 }).parallel, 0);
  assert.equal(cleanParams(simOf("lens")!, { focal: 0 }).focal, 10);
  assert.equal(runSim("nope", {}), null);
  assert.equal(SIMS.length, 6);
  for (const s of SIMS) assert.ok(runSim(s.key, {})!.outputs.length > 0, s.key);
});

test("activities and answers", () => {
  assert.equal(activityRefusal({ simKey: "waves", instructions: "Find how speed changes with f.", dueOn: null, today: "2026-12-22" }), null);
  assert.match(activityRefusal({ simKey: "x", instructions: "Find how speed changes", dueOn: null, today: "2026-12-22" })!, /from the list/);
  assert.match(activityRefusal({ simKey: "waves", instructions: "short", dueOn: null, today: "2026-12-22" })!, /10 characters/);
  assert.match(activityRefusal({ simKey: "waves", instructions: "Find how speed changes", dueOn: "2026-12-01", today: "2026-12-22" })!, /past/);
  assert.equal(responseRefusal({ answer: "It doubles", dueOn: "2026-12-30", today: "2026-12-22", closed: false }), null);
  assert.match(responseRefusal({ answer: "It doubles", dueOn: "2026-12-20", today: "2026-12-22", closed: false })!, /due on/);
  assert.match(responseRefusal({ answer: " ", dueOn: null, today: "2026-12-22", closed: false })!, /Write/);
  assert.match(responseRefusal({ answer: "x".repeat(2001), dueOn: null, today: "2026-12-22", closed: false })!, /2,000/);
  assert.match(responseRefusal({ answer: "ok answer", dueOn: null, today: "2026-12-22", closed: true })!, /closed/);
});
