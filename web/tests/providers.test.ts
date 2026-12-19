import { test } from "node:test";
import assert from "node:assert/strict";
import { localMsisdn, msisdn, providerFor, providerOfRef } from "../src/lib/providers";

test("Ugandan phone numbers for MTN (256…) and Airtel (local part)", () => {
  assert.equal(msisdn("+256 772 000 001"), "256772000001");
  assert.equal(msisdn("0772000001"), "256772000001");
  assert.equal(localMsisdn("+256752000001"), "752000001");
});

test("sandbox unless a provider's settings are present; references name their provider", () => {
  for (const k of ["MTN_MOMO_SUBSCRIPTION_KEY", "MTN_MOMO_API_USER", "MTN_MOMO_API_KEY", "MTN_MOMO_TARGET_ENV", "AIRTEL_CLIENT_ID", "AIRTEL_CLIENT_SECRET"]) delete process.env[k];
  assert.equal(providerFor("mtn_momo").name, "sandbox");
  assert.equal(providerFor("airtel_money").name, "sandbox");
  Object.assign(process.env, { MTN_MOMO_SUBSCRIPTION_KEY: "s", MTN_MOMO_API_USER: "u", MTN_MOMO_API_KEY: "k", MTN_MOMO_TARGET_ENV: "sandbox" });
  assert.equal(providerFor("mtn_momo").name, "mtn_momo");
  assert.equal(providerOfRef("MTN-0b0c2f9e-6d3a-4c1e-9b7a-1f2e3d4c5b6a").name, "mtn_momo");
  assert.equal(providerOfRef("AIR0123456789abcdef0123").name, "airtel_money");
  assert.equal(providerOfRef("SBX-1").name, "sandbox");
});
