import { test } from "node:test";
import assert from "node:assert/strict";
import { dnsVerdict, cleanBlocks, domainRefusal, isApex, isOwnHost, linkRefusal, slugRefusal, starterBlocks, blocksText } from "../src/lib/site-rules";

test("page addresses and links", () => {
  assert.equal(slugRefusal("admissions"), null);
  assert.equal(slugRefusal("term-dates-2027"), null);
  assert.ok(slugRefusal("Term Dates"));
  assert.ok(slugRefusal("-x"));
  assert.equal(linkRefusal("contact"), null);
  assert.equal(linkRefusal("https://uneb.ac.ug/results"), null);
  assert.equal(linkRefusal("mailto:info@school.ac.ug"), null);
  assert.equal(linkRefusal("tel:+256 700 000000"), null);
  assert.ok(linkRefusal("javascript:alert(1)"));
  assert.ok(linkRefusal("http://insecure.example"));
  assert.ok(linkRefusal("https://x.y/\"onmouseover=1"));
});

test("blocks", () => {
  assert.ok(cleanBlocks(starterBlocks("Demo")).ok);
  assert.equal(cleanBlocks({}).ok, false);
  assert.equal(cleanBlocks([{ type: "script" }]).ok, false);
  assert.equal(cleanBlocks([{ type: "button", label: "Go", link: "javascript:x" }]).ok, false);
  assert.equal(cleanBlocks([{ type: "button", label: "", link: "contact" }]).ok, false);
  assert.equal(cleanBlocks([{ type: "cards", cards: Array(7).fill({ title: "a", text: "b" }) }]).ok, false);
  assert.equal(cleanBlocks([{ type: "text", markdown: "x".repeat(20_001) }]).ok, false);
  assert.equal(cleanBlocks(Array(41).fill({ type: "divider" })).ok, false);
  const r = cleanBlocks([{ type: "contact", extra: "<b>" }, { type: "hero", title: "Hi", subtitle: "", buttonLabel: "", buttonLink: "", onload: "x" }]);
  assert.deepEqual(r.ok && r.blocks, [{ type: "contact" }, { type: "hero", title: "Hi", subtitle: "", buttonLabel: "", buttonLink: "" }]);
  assert.match(blocksText([{ type: "cards", cards: [{ title: "Boarding", text: "Safe dorms" }] }]), /Boarding Safe dorms/);
});

test("custom domains", () => {
  assert.equal(domainRefusal("www.stmarys.ac.ug"), null);
  assert.equal(domainRefusal("stmarys.ac.ug"), null);
  assert.ok(domainRefusal("https://stmarys.ac.ug"));
  assert.ok(domainRefusal("stmarys"));
  assert.ok(domainRefusal("educom.alfinega.com"));
  assert.ok(domainRefusal("x.vercel.app"));
  assert.ok(domainRefusal("bad_domain.com"));
  assert.equal(isApex("stmarys.ac.ug"), true);
  assert.equal(isApex("www.stmarys.ac.ug"), false);
  assert.equal(isApex("school.com"), true);
  assert.equal(isOwnHost("educom.alfinega.com", "educom.alfinega.com"), true);
  assert.equal(isOwnHost("localhost:3100", "educom.alfinega.com"), true);
  assert.equal(isOwnHost("alffy-educom-abc.vercel.app", "educom.alfinega.com"), true);
  assert.equal(isOwnHost("www.stmarys.ac.ug", "educom.alfinega.com"), false);
});

test("domain ownership check", () => {
  assert.equal(dnsVerdict([["educom-verify=abc"]], "abc").ok, true);
  assert.equal(dnsVerdict([["educom-ver", "ify=abc"]], "abc").ok, true);
  assert.match(dnsVerdict([], "abc").result, /No TXT record/);
  assert.match(dnsVerdict([["educom-verify=zzz"]], "abc").result, /doesn't match/);
});
