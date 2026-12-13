import { test } from "node:test";
import assert from "node:assert/strict";
import { REST_ENDPOINTS, matchRest, restFor } from "../src/lib/rest/endpoints";

test("REST paths match their endpoints and path parameters", () => {
  const m = matchRest("GET", "/students/abc");
  assert.ok(m && "endpoint" in m);
  assert.equal(m.endpoint.rpc, "StudentService/GetStudent");
  assert.deepEqual(m.params, { id: "abc" });
  const list = matchRest("GET", "/students/");
  assert.ok(list && "endpoint" in list && list.endpoint.rpc === "StudentService/ListStudents");
});

test("a known path with the wrong verb lists the allowed verbs", () => {
  assert.deepEqual(matchRest("DELETE", "/announcements"), { allowed: ["GET", "POST"] });
  assert.equal(matchRest("GET", "/nope"), null);
});

test("every endpoint is unique and findable by method name", () => {
  const keys = REST_ENDPOINTS.map((e) => `${e.verb} ${e.path}`);
  assert.equal(new Set(keys).size, keys.length);
  for (const e of REST_ENDPOINTS) assert.equal(restFor(e.rpc.split("/")[1]), e);
});
