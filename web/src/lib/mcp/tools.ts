import type { ApiScope } from "../api-scopes";
import { PACKAGE, SERVICES, messageFields, nestedMessages, type RefMethod } from "../rpc/reference";

/* The MCP tools (C-EDU-106): one tool for every developer API method, built from the same .proto descriptors as the API
   reference and the REST API, so the three can't drift apart. Each call runs the API method in-process with the caller's
   API key, so scopes, school scoping, rate limits and the per-key audit log are exactly the API's. Pure, so tests read it. */

type Schema = Record<string, unknown>;
export type McpTool = {
  name: string; title: string; description: string; inputSchema: Schema;
  annotations: { title: string; readOnlyHint: boolean; destructiveHint: boolean; idempotentHint: boolean; openWorldHint: boolean };
  rpc: string; path: string; scope: ApiScope; money: boolean;
};

/** Scopes that move money (fees, the marketplace, wallets, payroll). Their write tools are marked destructive. */
export const MONEY_SCOPES = new Set<string>(["market:buy", "market:manage", "wallet:write", "payroll:write"]);
const DESTRUCTIVE = /^(Delete|Remove|Cancel|Close|Revoke|Reject|Decline|Void|Reverse|Withdraw|Refund|Pay|Buy|Transfer|Terminate|Archive|Ban|Hide|Publish|Send|Approve|Release|Clear|Reset|Unpublish|End|Suspend)/;

export const toolName = (method: string) => method.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();
const words = (method: string) => { const w = method.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase(); return w.charAt(0).toUpperCase() + w.slice(1); };

function fieldSchema(type: string, doc: string): Schema {
  const list = type.startsWith("list of ");
  const base = list ? type.slice(8) : type;
  let s: Schema;
  if (base === "string") s = { type: "string" };
  else if (base === "integer") s = { type: "integer" };
  else if (base.startsWith("integer (sent as a string")) s = { type: "string", pattern: "^-?\\d+$", description: "64-bit integer, sent as a string" };
  else if (base === "boolean") s = { type: "boolean" };
  else if (base === "number") s = { type: "number" };
  else if (base.startsWith("bytes")) s = { type: "string", contentEncoding: "base64" };
  else if (base.startsWith("timestamp")) s = { type: "string", format: "date-time" };
  else s = { $ref: `#/$defs/${base}` };
  if (list) s = { type: "array", items: s };
  if (doc) s = s.$ref ? { allOf: [s], description: doc } : { ...s, description: [s.description, doc].filter(Boolean).join(". ") };
  return s;
}
function objectSchema(name: string): Schema {
  const fields = messageFields(name);
  const properties: Record<string, Schema> = {};
  for (const f of fields) properties[f.json] = fieldSchema(f.type, f.doc);
  // No field is marked required: proto3 fields all have defaults, and the API method answers with a clear error when one is missing.
  return { type: "object", properties, additionalProperties: false };
}
/** The tool's input: the API method's request message, with its nested messages under $defs. */
export function inputSchema(input: string): Schema {
  const defs: Record<string, Schema> = {};
  for (const n of nestedMessages(input)) if (n !== "Timestamp") defs[n] = objectSchema(n);
  return { ...objectSchema(input), ...(Object.keys(defs).length ? { $defs: defs } : {}) };
}

function tool(service: string, serviceDoc: string, m: RefMethod): McpTool {
  const money = MONEY_SCOPES.has(m.scope);
  const destructive = !m.readOnly && (money || DESTRUCTIVE.test(m.name));
  const area = service.replace(/Service$/, "");
  // Kept short: agents load every description. What applies to all tools is in the server's instructions.
  const description = [
    m.doc || `${words(m.name)} (${area}).${serviceDoc ? ` ${serviceDoc}` : ""}`,
    `Scope: ${m.scope}.`,
    money ? "Moves money; logged against the key." : "",
  ].filter(Boolean).join(" ");
  const title = `${area}: ${words(m.name)}`;
  return {
    name: toolName(m.name), title, description, inputSchema: inputSchema(m.input),
    annotations: { title, readOnlyHint: m.readOnly, destructiveHint: destructive, idempotentHint: m.readOnly, openWorldHint: false },
    rpc: `${service}/${m.name}`, path: `/${PACKAGE}.${service}/${m.name}`, scope: m.scope, money,
  };
}

/** API methods that are no tool: a parent's consent is theirs to give, never an assistant's (C-EDU-133). */
export const NOT_TOOLS = new Set(["ConsentService/ConfirmConsents"]);
let cache: McpTool[] | null = null;
/** Every tool, one per API method, apart from NOT_TOOLS. */
export function mcpTools(): McpTool[] {
  cache ??= SERVICES.flatMap((s) => s.methods.filter((m) => !NOT_TOOLS.has(`${s.name}/${m.name}`)).map((m) => tool(s.name, s.doc, m)));
  return cache;
}
export const findTool = (name: string) => mcpTools().find((t) => t.name === name) ?? null;
/** What tools/list returns for a tool (the internal fields stay here). */
export const listedTool = (t: McpTool) => ({ name: t.name, title: t.title, description: t.description, inputSchema: t.inputSchema, annotations: t.annotations });
