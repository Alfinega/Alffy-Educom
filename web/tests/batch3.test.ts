import { test } from "node:test";
import assert from "node:assert/strict";
import { base32Decode, base32Encode, totp, verifyTotp, seal, unseal, hashCode, recoveryCodes } from "../src/lib/totp";
import { screen } from "../src/lib/content-filter";
import { permsFor, rankOf, GRANTABLE } from "../src/lib/rbac";

test("TOTP matches the RFC 6238 SHA-1 test vector and blocks replays", () => {
  // RFC 6238 appendix B: secret "12345678901234567890", T = 59 s -> 94287082 (8 digits); 6-digit = 287082
  const secret = base32Encode(Buffer.from("12345678901234567890"));
  assert.equal(base32Decode(secret).toString(), "12345678901234567890");
  assert.equal(totp(secret, Math.floor(59 / 30)), "287082");
  assert.equal(totp(secret, Math.floor(1111111109 / 30)), "081804");
  const now = 1_800_000_000_000, step = Math.floor(now / 30000);
  const code = totp(secret, step);
  assert.equal(verifyTotp(secret, code, null, now), step);
  assert.equal(verifyTotp(secret, code, step, now), null, "same code twice is refused");
  assert.equal(verifyTotp(secret, totp(secret, step - 1), null, now), step - 1, "one step of clock drift is fine");
  assert.equal(verifyTotp(secret, totp(secret, step - 3), null, now), null);
});

test("secrets round-trip through AES-GCM and recovery codes hash", () => {
  const s = seal("JBSWY3DPEHPK3PXP");
  assert.notEqual(s, "JBSWY3DPEHPK3PXP");
  assert.equal(unseal(s), "JBSWY3DPEHPK3PXP");
  const tampered = s.slice(0, -2) + (s.endsWith("A") ? "BB" : "AA");
  assert.throws(() => unseal(tampered));
  const codes = recoveryCodes();
  assert.equal(new Set(codes).size, 10);
  assert.equal(hashCode(" " + codes[0].toUpperCase()), hashCode(codes[0]));
});

test("content filter: masks, blocks, flags and avoids false positives", () => {
  assert.equal(screen("Revise the River Niger, Scunthorpe and class assignments").action, "allow");
  assert.equal(screen("the naked eye can see Venus").action, "allow");
  const m = screen("this is fuuuck1ng annoying");
  assert.equal(m.action, "mask");
  assert.ok(!m.text.includes("fuuuck1ng"));
  assert.equal(screen("f u c k this").action, "block");
  assert.equal(screen("you're a b1tch", { strict: true }).action, "block");
  const g = screen("Don't tell ur parents, it's our little secret");
  assert.equal(g.action, "block");
  assert.equal(g.flag?.severity, "urgent");
  const sh = screen("I want to die", { minor: true });
  assert.equal(sh.action, "allow", "a child's cry for help is never silenced");
  assert.equal(sh.flag?.category, "self_harm");
  assert.equal(screen("I want to die").flag, null, "only a child's words open a self-harm case");
  assert.equal(screen("call me 0772 123 456", { minor: true }).text, "call me [number hidden]");
  assert.equal(screen("bring the gizmo", { extraWords: ["gizmo"] }).action, "block");
});

test("roles: ranks, safeguarding perms and custom-role limits", () => {
  assert.ok(rankOf([{ role: "institution_admin" }], null) > rankOf([{ role: "hod" }, { role: "parent" }], null));
  assert.equal(rankOf([], "system_admin"), 90);
  const teacher = permsFor([{ role: "staff", department: "Languages", attributes: {} }], null);
  assert.ok(teacher.has("safeguarding.flag") && !teacher.has("safeguarding.manage"));
  const lead = permsFor([{ role: "staff", department: "Languages", attributes: { safeguardingLead: true } }], null);
  assert.ok(lead.has("safeguarding.manage"));
  const parent = permsFor([{ role: "parent", department: null, attributes: {} }], null);
  assert.ok(parent.has("safeguarding.report") && !parent.has("safeguarding.flag"));
  for (const p of ["members.manage", "roles.manage", "settings.manage", "switches.manage", "safeguarding.manage"] as const) assert.ok(!GRANTABLE.has(p), `${p} can't be given by a custom role`);
});
