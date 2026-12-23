import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { LABEL, parseScopes, pkceOk, redirectOk, seal, unseal } from "../src/lib/oauth/rules";

const S = "test-secret";

test("sealed tokens round-trip, expire, and can't be forged or swapped between kinds", () => {
  const tok = seal({ a: 1 }, S, LABEL.code, 60);
  assert.equal(unseal<{ a: number }>(tok, S, LABEL.code)?.a, 1);
  assert.equal(unseal(tok, S, LABEL.client), null, "a code is not a client id");
  assert.equal(unseal(tok, "other", LABEL.code), null, "another secret");
  const [body, sig] = tok.split(".");
  const forged = Buffer.from(JSON.stringify({ a: 2, exp: 9e9 })).toString("base64url");
  assert.equal(unseal(`${forged}.${sig}`, S, LABEL.code), null, "changed body");
  assert.equal(unseal(`${body}.x${sig.slice(1)}`, S, LABEL.code), null);
  assert.equal(unseal(seal({ a: 1 }, S, LABEL.code, 60, Date.now() - 120_000), S, LABEL.code), null, "expired");
  assert.equal(unseal("", S, LABEL.code), null);
});

test("PKCE S256", () => {
  const v = "a".repeat(43) + "-._~";
  const ch = createHash("sha256").update(v).digest("base64url");
  assert.ok(pkceOk(v, ch));
  assert.ok(!pkceOk(v + "x", ch));
  assert.ok(!pkceOk("short", createHash("sha256").update("short").digest("base64url")), "verifier too short");
  assert.ok(!pkceOk(v, ""));
});

test("only Claude's own sites may receive codes", () => {
  assert.ok(redirectOk("https://claude.ai/api/mcp/auth_callback"));
  assert.ok(redirectOk("https://claude.com/api/mcp/auth_callback"));
  for (const bad of ["http://claude.ai/api/mcp/auth_callback", "https://chatgpt.com/connector_platform_oauth_redirect", "https://claude.ai.evil.com/cb",
    "https://evil.com/?claude.ai", "https://claude.ai:8443/cb", "https://claude.ai/cb#x", "https://u:p@claude.ai/cb", "http://localhost:3000/cb", "javascript:alert(1)", "nonsense"])
    assert.ok(!redirectOk(bad), bad);
});

test("scope strings keep only real API scopes", () => {
  assert.deepEqual(parseScopes("school:read students:read bogus school:read"), ["school:read", "students:read"]);
  assert.deepEqual(parseScopes(undefined), []);
});
