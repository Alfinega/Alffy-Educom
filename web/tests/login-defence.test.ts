import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanCidr, clientIp, impossibleTravel, ipInCidr, kmBetween, placeFrom } from "../src/lib/login-defence-rules";

test("network ranges: IPv4, IPv6, single addresses, and no ranges wide enough to block everyone", () => {
  assert.equal(cleanCidr("41.210.0.0/16"), "41.210.0.0/16");
  assert.equal(cleanCidr(" 102.85.3.4 "), "102.85.3.4/32");
  assert.equal(cleanCidr("2001:db8::/32"), "2001:db8::/32");
  assert.equal(cleanCidr("0.0.0.0/0"), null);
  assert.equal(cleanCidr("10.0.0.0/4"), null);
  assert.equal(cleanCidr("300.1.1.1"), null);
  assert.equal(cleanCidr("hello"), null);
  assert.ok(ipInCidr("41.210.5.9", "41.210.0.0/16"));
  assert.ok(!ipInCidr("41.211.5.9", "41.210.0.0/16"));
  assert.ok(ipInCidr("102.85.3.4", "102.85.3.4/32") && !ipInCidr("102.85.3.5", "102.85.3.4/32"));
  assert.ok(ipInCidr("2001:db8:1::5", "2001:db8::/32") && !ipInCidr("2001:db9::1", "2001:db8::/32"));
  assert.ok(!ipInCidr("41.210.5.9", "2001:db8::/32")); // different families never match
  assert.ok(ipInCidr("::ffff:41.210.5.9", "::ffff:41.210.0.0/112"));
  assert.equal(clientIp("41.210.5.9, 10.0.0.1"), "41.210.5.9");
  assert.equal(clientIp(""), null);
});

test("impossible travel: Kampala then London an hour later is flagged; a day later, or a nearby town, is not", () => {
  const kla = { lat: 0.3476, lon: 32.5825 }, lon = { lat: 51.5072, lon: -0.1276 }, entebbe = { lat: 0.0512, lon: 32.4637 };
  const t0 = new Date("2026-12-22T08:00:00Z");
  assert.ok(Math.abs(kmBetween(kla, lon) - 6460) < 50); // great-circle distance Kampala to London
  const hit = impossibleTravel({ ...kla, at: t0 }, { ...lon, at: new Date(t0.getTime() + 3_600_000) });
  assert.ok(hit && hit.kmh > 900 && hit.km > 6000);
  assert.equal(impossibleTravel({ ...kla, at: t0 }, { ...lon, at: new Date(t0.getTime() + 24 * 3_600_000) }), null);
  assert.equal(impossibleTravel({ ...kla, at: t0 }, { ...entebbe, at: new Date(t0.getTime() + 60_000) }), null);
  assert.equal(impossibleTravel(null, { ...lon, at: t0 }), null);
});

test("location comes from Vercel's headers, and only when they are there", () => {
  const h = (o: Record<string, string>) => ({ get: (k: string) => o[k] ?? null });
  const p = placeFrom(h({ "x-vercel-ip-latitude": "0.3476", "x-vercel-ip-longitude": "32.5825", "x-vercel-ip-country": "UG", "x-vercel-ip-city": "Kampala" }));
  assert.ok(p && p.country === "UG" && p.city === "Kampala" && p.lat === 0.3476);
  assert.equal(placeFrom(h({})), null);
  assert.equal(placeFrom(h({ "x-vercel-ip-latitude": "abc", "x-vercel-ip-longitude": "1" })), null);
});
