import { test } from "node:test";
import assert from "node:assert/strict";
import { SERVICES } from "../src/lib/rpc/reference";
import { METHOD_SCOPES } from "../src/lib/rpc/scopes";
import { REST_ENDPOINTS } from "../src/lib/rest/endpoints";
import { MONEY_SCOPES, findTool, mcpTools, NOT_TOOLS } from "../src/lib/mcp/tools";

/* C-EDU-106: every developer API action is an MCP tool, one for one. */

const methods = SERVICES.flatMap((s) => s.methods.map((m) => `${s.name}/${m.name}`));

test("every API method has exactly one MCP tool, apart from a parent's own consent, and no tool runs anything else", () => {
  const tools = mcpTools();
  assert.deepEqual([...NOT_TOOLS], ["ConsentService/ConfirmConsents"], "an assistant never gives a parent's consent (C-EDU-133)");
  assert.equal(tools.length, methods.length - NOT_TOOLS.size);
  assert.equal(new Set(tools.map((t) => t.name)).size, tools.length, "tool names are unique");
  const byRpc = new Set(tools.map((t) => t.rpc));
  const missing = methods.filter((m) => !byRpc.has(m) && !NOT_TOOLS.has(m));
  assert.deepEqual(missing, [], `API methods with no MCP tool: ${missing.join(", ")}`);
  for (const t of tools) assert.ok(methods.includes(t.rpc), `${t.name} runs an unknown method`);
});

test("every REST endpoint's action is an MCP tool too", () => {
  const byRpc = new Set(mcpTools().map((t) => t.rpc));
  const missing = REST_ENDPOINTS.filter((e) => !byRpc.has(e.rpc) && !NOT_TOOLS.has(e.rpc)).map((e) => `${e.verb} ${e.path}`);
  assert.deepEqual(missing, []);
});

test("every tool carries its method's scope; nothing kept off the API appears", () => {
  for (const t of mcpTools()) assert.equal(t.scope, METHOD_SCOPES[t.path.slice(1)], t.name);
  // Kept off the API (D-EDU-108), so off MCP too: changing passwords, emails, roles, API keys, webhooks or providers, and safeguarding notes.
  const off = mcpTools().filter((t) => /password|safeguarding|webhook|api_key|provider/.test(t.name) || (!t.annotations.readOnlyHint && /_roles?(_|$)|_email$/.test(t.name)));
  assert.deepEqual(off.map((t) => t.name), []);
});

test("read tools say so, money tools are destructive, schemas are objects", () => {
  for (const t of mcpTools()) {
    assert.equal(t.inputSchema.type, "object", t.name);
    if (t.annotations.readOnlyHint) assert.equal(t.annotations.destructiveHint, false, t.name);
    if (MONEY_SCOPES.has(t.scope) && !t.annotations.readOnlyHint) assert.equal(t.annotations.destructiveHint, true, t.name);
    assert.ok(t.description.length > 20 && /^[a-z0-9_]{1,64}$/.test(t.name), t.name);
  }
  assert.equal(findTool("list_students")?.annotations.readOnlyHint, true);
});
