import { test } from "node:test";
import assert from "node:assert/strict";
import { ELEMENTS, MODELS, bondAngle, modelOf } from "../src/lib/molecules";

test("molecule shapes match the textbook angles", () => {
  assert.ok(Math.abs(bondAngle(modelOf("water")!, 1, 0, 2) - 104.5) < 1);
  assert.ok(Math.abs(bondAngle(modelOf("carbon-dioxide")!, 1, 0, 2) - 180) < 0.01);
  assert.ok(Math.abs(bondAngle(modelOf("methane")!, 1, 0, 2) - 109.47) < 0.1);
  assert.ok(Math.abs(bondAngle(modelOf("ammonia")!, 1, 0, 2) - 107) < 1.5);
});

test("every model is drawable: known elements, bonds between real atoms", () => {
  for (const m of MODELS) {
    for (const a of m.atoms) assert.ok(ELEMENTS[a.el], `${m.key} ${a.el}`);
    for (const b of m.bonds) assert.ok(b.a < m.atoms.length && b.b < m.atoms.length && b.a !== b.b, m.key);
  }
  const nacl = modelOf("sodium-chloride")!;
  assert.equal(nacl.atoms.length, 27);
  assert.equal(nacl.bonds.length, 54);
  assert.equal(nacl.atoms.filter((a) => a.el === "Na").length, 14);
});
