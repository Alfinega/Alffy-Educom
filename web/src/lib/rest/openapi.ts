import { API_SCOPES } from "../api-scopes";
import { PACKAGE, SERVICES, messageFields, nestedMessages } from "../rpc/reference";
import { REST_BASE, REST_ENDPOINTS } from "./endpoints";

/* OpenAPI 3.1 description of the REST API, built from the .proto descriptors and the endpoint table. */

type Schema = Record<string, unknown>;

function fieldSchema(type: string): Schema {
  const list = type.startsWith("list of ");
  const base = list ? type.slice(8) : type;
  let s: Schema;
  if (base === "string") s = { type: "string" };
  else if (base === "integer") s = { type: "integer" };
  else if (base.startsWith("integer (sent as a string")) s = { type: "string", pattern: "^-?\\d+$", description: "64-bit integer, sent as a string" };
  else if (base === "boolean") s = { type: "boolean" };
  else if (base.startsWith("bytes")) s = { type: "string", format: "byte" };
  else if (base === "number") s = { type: "number" };
  else if (base.startsWith("timestamp")) s = { type: "string", format: "date-time" };
  else s = { $ref: `#/components/schemas/${base}` };
  return list ? { type: "array", items: s } : s;
}

function messageSchema(name: string): Schema {
  const fields = messageFields(name);
  const properties: Record<string, Schema> = {};
  for (const f of fields) {
    const s = fieldSchema(f.type);
    properties[f.json] = f.doc ? (s.$ref ? { allOf: [s], description: f.doc } : { ...s, description: f.doc }) : s;
  }
  return { type: "object", properties, required: fields.filter((f) => !f.optional && !f.repeated && !fieldSchema(f.type).$ref).map((f) => f.json) };
}

const ERROR = { description: "Error", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } };

export function openApi() {
  const methods = new Map<string, (typeof SERVICES)[number]["methods"][number] & { service: string }>(SERVICES.flatMap((s) => s.methods.map((m) => [`${s.name}/${m.name}`, { ...m, service: s.name }] as const)));
  const schemas: Record<string, Schema> = {
    Error: { type: "object", properties: { error: { type: "object", properties: { code: { type: "string", description: "Machine-readable reason, e.g. missing_scope" }, message: { type: "string" } }, required: ["code", "message"] } }, required: ["error"] },
  };
  const addSchema = (name: string) => {
    for (const n of [name, ...nestedMessages(name)]) if (!schemas[n] && n !== "Timestamp") schemas[n] = messageSchema(n);
  };
  const paths: Record<string, Record<string, unknown>> = {};
  for (const e of REST_ENDPOINTS) {
    const m = methods.get(e.rpc)!;
    addSchema(m.output);
    if (e.verb === "POST") addSchema(m.input);
    const inFields = new Map(messageFields(m.input).map((f) => [f.json, f]));
    const parameters = [
      ...(e.params ?? []).map((p) => ({ name: p, in: "path", required: true, schema: { type: "string", format: "uuid" } })),
      ...(e.query ?? []).map((q) => {
        if (q === "limit") return { name: q, in: "query", description: "Rows per page, 1 to 100 (default 50)", schema: { type: "integer" } };
        if (q === "offset") return { name: q, in: "query", description: "Rows to skip (default 0)", schema: { type: "integer" } };
        const f = inFields.get(q);
        return { name: q, in: "query", required: !!f && !f.optional, description: f?.doc || undefined, schema: { type: "string" } };
      }),
    ];
    (paths[`${REST_BASE}${e.path}`] ??= {})[e.verb.toLowerCase()] = {
      operationId: m.name.charAt(0).toLowerCase() + m.name.slice(1),
      summary: m.doc,
      description: `Runs the ConnectRPC method ${PACKAGE}.${e.rpc}, with the same fields. Scope: ${m.scope}.`,
      tags: [m.service.replace(/Service$/, "")],
      security: [{ apiKey: [m.scope] }],
      ...(parameters.length ? { parameters } : {}),
      ...(e.verb === "POST" ? { requestBody: { required: true, content: { "application/json": { schema: { $ref: `#/components/schemas/${m.input}` } } } } } : {}),
      responses: {
        [e.status]: { description: "OK", content: { "application/json": { schema: { $ref: `#/components/schemas/${m.output}` } } } },
        400: ERROR, 401: ERROR, 403: ERROR, 404: ERROR, 422: ERROR, 429: ERROR,
      },
    };
  }
  return {
    openapi: "3.1.0",
    info: {
      title: "EDUCOM REST API",
      version: "1",
      description: "REST access to the EDUCOM developer API. ConnectRPC at /api/rpc is the recommended way in; this REST API runs the same methods and returns the same JSON.",
    },
    servers: [{ url: "https://educom.alfinega.com" }],
    components: {
      securitySchemes: { apiKey: { type: "http", scheme: "bearer", description: `API key from EDUCOM > Developer API. Scopes: ${Object.keys(API_SCOPES).join(", ")}.` } },
      schemas,
    },
    paths,
  };
}
