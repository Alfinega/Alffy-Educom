import "server-only";
import { rpcHandlers } from "../rpc/router";
import { findTool, listedTool, mcpTools } from "./tools";

/* EDUCOM's MCP server (C-EDU-106): Model Context Protocol over Streamable HTTP at /api/mcp, stateless (no sessions), answering
   each JSON-RPC request with one JSON reply. Tools are listed by ./tools; a call runs the matching API method in-process with
   the caller's own API key (Authorization: Bearer edu_...), so it can do exactly what the developer API lets that key do. */

export const PROTOCOL_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
export const SERVER_INFO = { name: "educom", title: "EDUCOM", version: "1.0.0" };
const INSTRUCTIONS = "EDUCOM school management. Every tool is one EDUCOM developer API method and acts as the owner of the API key in their school, "
  + "limited to the scope named in its description, which the key must carry. "
  + "The owner's role, strikes and the school's kill switches still apply. Read tools (list_*, get_*) change nothing. Tools marked destructive send messages, publish, "
  + "delete or move money: confirm with the person before calling them. Lists take page.limit (1 to 100) and page.offset.";
const MAX_TEXT = 200_000;

type Rpc = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };
const ok = (id: Rpc["id"], result: unknown) => ({ jsonrpc: "2.0", id: id ?? null, result });
const err = (id: Rpc["id"], code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

/** Runs one tool: the API method with the caller's headers. Errors come back as tool results so the agent can read them. */
async function callTool(name: string, args: unknown, req: Request) {
  const t = findTool(name);
  if (!t) return { error: err(null, -32602, `Unknown tool '${name}'. Call tools/list to see them.`) };
  if (args != null && (typeof args !== "object" || Array.isArray(args))) return { result: { content: [{ type: "text", text: "Arguments must be a JSON object." }], isError: true } };
  const handler = rpcHandlers.get(t.path);
  if (!handler) return { result: { content: [{ type: "text", text: "This tool isn't wired up. It has been logged." }], isError: true } };
  const headers = new Headers({ "content-type": "application/json", "connect-protocol-version": "1" });
  for (const h of ["authorization", "x-api-key", "x-forwarded-for", "x-real-ip"]) { const v = req.headers.get(h); if (v) headers.set(h, v); }
  headers.set("user-agent", `${req.headers.get("user-agent") ?? "mcp-client"} (EDUCOM MCP)`);
  const res = await handler(new Request(new URL(`/api/rpc${t.path}`, req.url), { method: "POST", headers, body: JSON.stringify(args ?? {}) }));
  const text = await res.text();
  let out: unknown = {};
  try { out = text ? JSON.parse(text) : {}; } catch { out = { message: "Something went wrong. It has been logged." }; }
  if (!res.ok) {
    const e = out as { code?: string; message?: string };
    const reason = res.headers.get("educom-error") ?? e.code ?? "server_error";
    return { result: { content: [{ type: "text", text: `${reason}: ${e.message ?? "Something went wrong."}` }], isError: true } };
  }
  let body = JSON.stringify(out, null, 1);
  if (body.length > MAX_TEXT) body = `${body.slice(0, MAX_TEXT)}\n… (cut short; ask for a smaller page with page.limit)`;
  return { result: { content: [{ type: "text", text: body }], structuredContent: out } };
}

async function handleOne(m: Rpc, req: Request): Promise<object | null> {
  if (!m || typeof m !== "object" || m.jsonrpc !== "2.0" || typeof m.method !== "string") return err(m?.id, -32600, "Not a JSON-RPC 2.0 request.");
  const isNotice = m.id === undefined;
  switch (m.method) {
    case "initialize": {
      const asked = String(m.params?.protocolVersion ?? "");
      return ok(m.id, {
        protocolVersion: PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions: INSTRUCTIONS,
      });
    }
    case "ping": return isNotice ? null : ok(m.id, {});
    case "tools/list": return ok(m.id, { tools: mcpTools().map(listedTool) });
    case "tools/call": {
      const name = String(m.params?.name ?? "");
      const r = await callTool(name, m.params?.arguments, req);
      return r.error ? { ...r.error, id: m.id ?? null } : ok(m.id, r.result);
    }
    case "resources/list": return ok(m.id, { resources: [] });
    case "prompts/list": return ok(m.id, { prompts: [] });
    default:
      if (isNotice || m.method.startsWith("notifications/")) return null;
      return err(m.id, -32601, `EDUCOM's MCP server doesn't have '${m.method}'.`);
  }
}

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, content-type, mcp-protocol-version, mcp-session-id, x-api-key, last-event-id",
  "access-control-allow-methods": "POST, GET, DELETE, OPTIONS",
  "access-control-expose-headers": "mcp-session-id, mcp-protocol-version",
};
const reply = (status: number, body?: unknown) =>
  body === undefined ? new Response(null, { status, headers: { ...CORS, "cache-control": "no-store" } }) : Response.json(body, { status, headers: { ...CORS, "cache-control": "no-store" } });

/** POST /api/mcp: one JSON-RPC message (or an older client's batch). Cookies are never read: only the API key counts. */
export async function handleMcp(req: Request): Promise<Response> {
  let body: unknown;
  try { body = await req.json(); } catch { return reply(400, err(null, -32700, "The body must be JSON.")); }
  if (Array.isArray(body)) {
    if (!body.length || body.length > 20) return reply(400, err(null, -32600, "Send between 1 and 20 messages."));
    const out = (await Promise.all(body.map((m) => handleOne(m as Rpc, req)))).filter(Boolean);
    return out.length ? reply(200, out) : reply(202);
  }
  const out = await handleOne(body as Rpc, req);
  return out ? reply(200, out) : reply(202);
}
export const mcpOptions = () => reply(204);
/** No server-to-client stream: this server is stateless. */
export const mcpGet = () => new Response("EDUCOM's MCP server answers POST requests. See https://educom.alfinega.com/developers#mcp.", { status: 405, headers: { ...CORS, allow: "POST, OPTIONS" } });
