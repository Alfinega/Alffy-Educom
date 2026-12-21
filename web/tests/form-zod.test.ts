import { test } from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { flag, formId, many, optionalId, readField, readForm, text, tryReadForm } from "../src/lib/form";
import { runtimeVersion } from "../src/lib/app-updates-manifest";

const ID = "6f1d3c2a-8b4e-4f7a-9c1d-2e3f4a5b6c7d";
const form = (pairs: [string, string][]) => { const fd = new FormData(); pairs.forEach(([k, v]) => fd.append(k, v)); return fd; };

test("flag reads checkboxes and yes flags, missing is false", () => {
  const fd = form([["a", "on"], ["b", "1"], ["c", "0"]]);
  assert.deepEqual([readField(fd, "a", flag), readField(fd, "b", flag), readField(fd, "c", flag), readField(fd, "d", flag)], [true, true, false, false]);
});

test("readForm parses ids and throws ZodError on a tampered id", () => {
  assert.deepEqual(readForm(form([["id", ID]]), { id: formId }), { id: ID });
  assert.throws(() => readForm(form([["id", "1 or 1=1"]]), { id: formId }), z.ZodError);
});

test("tryReadForm gives null instead of throwing", () => {
  assert.equal(tryReadForm(form([["id", "x"]]), { id: formId }), null);
  assert.deepEqual(tryReadForm(form([["id", ID], ["response", "yes"]]), { id: formId, response: z.enum(["yes", "no"]) }), { id: ID, response: "yes" });
});

test("optionalId treats blank as none", () => {
  assert.equal(readField(form([["campusId", ""]]), "campusId", optionalId), undefined);
  assert.equal(readField(form([["campusId", ` ${ID} `]]), "campusId", optionalId), ID);
  assert.throws(() => readField(form([["campusId", "nope"]]), "campusId", optionalId), z.ZodError);
});

test("many collects one or several values", () => {
  assert.deepEqual(readField(form([]), "s", many(z.uuid())), []);
  assert.deepEqual(readField(form([["s", ID]]), "s", many(z.uuid())), [ID]);
  assert.deepEqual(readField(form([["s", ID], ["s", ID]]), "s", many(z.uuid())), [ID, ID]);
});

test("text caps length and defaults to empty", () => {
  assert.equal(readField(form([]), "t", text(5)), "");
  assert.throws(() => readField(form([["t", "toolong"]]), "t", text(5)), z.ZodError);
});

test("files are refused where text is expected", () => {
  const fd = new FormData();
  fd.append("t", new Blob(["x"]), "x.txt");
  assert.throws(() => readField(fd, "t", text(5)), z.ZodError);
});

test("runtime version accepts app versions only", () => {
  assert.ok(runtimeVersion.safeParse("1").success);
  assert.ok(runtimeVersion.safeParse("0.4.0-exp").success);
  assert.ok(!runtimeVersion.safeParse("../secrets").success);
  assert.ok(!runtimeVersion.safeParse(null).success);
});
