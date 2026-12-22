import "server-only";
import { PACKAGE } from "../rpc/reference";
import { rpcHandlers } from "../rpc/router";
import { REST_BASE, matchRest } from "./endpoints";

/** HTTP status for each Connect error code. */
const STATUS: Record<string, number> = {
  invalid_argument: 400, failed_precondition: 422, out_of_range: 400, unauthenticated: 401, permission_denied: 403, not_found: 404,
  already_exists: 409, aborted: 409, resource_exhausted: 429, unimplemented: 404, unavailable: 503, deadline_exceeded: 504,
};

const json = (status: number, body: unknown, extra: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { "cache-control": "no-store", ...extra } });
const fail = (status: number, code: string, message: string, extra: Record<string, string> = {}) => json(status, { error: { code, message } }, extra);

const camel = (s: string) => s.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
const ALIASES: Record<string, string> = { q: "query" };

/** Turns the query string into a ConnectRPC request message. */
function fromQuery(url: URL, allowed: string[]) {
  const msg: Record<string, unknown> = {};
  const page: Record<string, number> = {};
  for (const [raw, value] of url.searchParams) {
    // Names starting with "_" are left for proxies and tools (for example cache busters or Vercel share links).
    if (raw.startsWith("_")) continue;
    const name = ALIASES[raw] ?? camel(raw);
    if (!allowed.includes(name)) {
      throw new RestError(400, "invalid_request", allowed.length ? `Unknown query parameter '${raw}'. This endpoint takes: ${allowed.join(", ")}.` : `This endpoint takes no query parameters.`);
    }
    if (name === "limit" || name === "offset") {
      if (!/^\d+$/.test(value)) throw new RestError(400, "invalid_request", `${name} must be a whole number.`);
      page[name] = Number(value);
    } else if (value !== "") msg[name] = value === "true" ? true : value === "false" ? false : value;
  }
  if (Object.keys(page).length) msg.page = page;
  return msg;
}

class RestError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

/**
 * Handles one /api/v1 request: finds the endpoint, builds the ConnectRPC request from the path,
 * query string or JSON body, runs the method in-process with the caller's headers, and answers
 * with plain HTTP statuses and { error: { code, message } } on failure.
 */
export async function handleRest(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname.slice(REST_BASE.length) || "/";
  const found = matchRest(req.method, path);
  if (!found) return fail(404, "not_found", `No endpoint at ${REST_BASE}${path}. See https://educom.alfinega.com/docs/api#rest.`);
  if ("allowed" in found) return fail(405, "method_not_allowed", `Use ${found.allowed.join(" or ")} here.`, { allow: found.allowed.join(", ") });
  const { endpoint, params } = found;

  let msg: Record<string, unknown>;
  try {
    if (endpoint.verb === "POST") {
      const body = await req.json().catch(() => {
        throw new RestError(400, "invalid_json", "The request body must be a JSON object.");
      });
      if (!body || typeof body !== "object" || Array.isArray(body)) throw new RestError(400, "invalid_json", "The request body must be a JSON object.");
      msg = { ...(body as Record<string, unknown>) };
      // Older REST clients sent attendance marks as "records".
      if (endpoint.rpc.endsWith("/MarkAttendance") && msg.records && !msg.marks) {
        msg.marks = msg.records;
        delete msg.records;
      }
    } else {
      msg = fromQuery(url, endpoint.query ?? []);
    }
    Object.assign(msg, params);
  } catch (e) {
    if (e instanceof RestError) return fail(e.status, e.code, e.message);
    throw e;
  }

  const rpcPath = `/${PACKAGE}.${endpoint.rpc}`;
  const handler = rpcHandlers.get(rpcPath);
  if (!handler) return fail(500, "server_error", "This endpoint isn't wired up. It has been logged.");

  const headers = new Headers({ "content-type": "application/json", "connect-protocol-version": "1" });
  for (const h of ["authorization", "x-api-key", "user-agent", "x-forwarded-for", "x-real-ip"]) {
    const v = req.headers.get(h);
    if (v) headers.set(h, v);
  }
  const res = await handler(new Request(new URL(`/api/rpc${rpcPath}`, url), { method: "POST", headers, body: JSON.stringify(msg) }));
  const text = await res.text();
  let out: unknown = {};
  try {
    out = text ? JSON.parse(text) : {};
  } catch {
    console.error("REST gateway: non-JSON answer from", rpcPath, res.status);
    return fail(500, "server_error", "Something went wrong. It has been logged.");
  }

  if (res.ok) return json(endpoint.status, out);
  const err = out as { code?: string; message?: string };
  const reason = res.headers.get("educom-error") ?? err.code ?? "server_error";
  return fail(STATUS[err.code ?? ""] ?? 500, reason, err.message ?? "Something went wrong.");
}
