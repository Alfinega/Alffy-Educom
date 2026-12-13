import "server-only";
import { ZodError } from "zod";
import { auth } from "../better-auth";
import { buildCtx, Forbidden, type Ctx } from "../auth";
import { audit } from "../audit";
import { UserError } from "../errors";
import { API_SCOPES, fromPermissions, toPermissions, type ApiScope } from "../api-scopes";

/** An error the API returns as { error: { code, message } } with this HTTP status. */
export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

export type ApiCall = { ctx: Ctx; url: URL; keyId: string; scopes: ApiScope[]; params: Record<string, string> };

const fail = (status: number, code: string, message: string) => Response.json({ error: { code, message } }, { status, headers: { "cache-control": "no-store" } });

function keyFrom(req: Request) {
  const h = req.headers.get("authorization");
  if (h?.toLowerCase().startsWith("bearer ")) return h.slice(7).trim();
  return req.headers.get("x-api-key")?.trim() || null;
}

/**
 * Wraps a /api/v1 route: checks the API key with Better Auth (hash lookup, enabled, expiry, rate limit, scope),
 * then builds the same EDUCOM context a signed-in person gets, so roles, strikes and kill switches still apply.
 */
export function api<P extends Record<string, string> = Record<string, string>>(
  scope: ApiScope,
  handler: (req: Request, call: ApiCall & { params: P }) => Promise<unknown>,
) {
  return async (req: Request, routeCtx?: { params: Promise<P> }) => {
    const key = keyFrom(req);
    if (!key) return fail(401, "missing_api_key", "Send your API key as 'Authorization: Bearer <key>' or in the 'x-api-key' header.");
    let res;
    try {
      res = await auth.api.verifyApiKey({ body: { key, permissions: toPermissions([scope]) } });
    } catch {
      return fail(401, "invalid_api_key", "That API key isn't valid.");
    }
    if (!res.valid || !res.key) {
      const code = String(res.error?.code ?? "");
      if (/RATE/i.test(code)) return fail(429, "rate_limited", "Too many requests for this key. The limit is 120 a minute.");
      if (/PERMISSION|SCOPE|UNAUTHORIZED_TO/i.test(code) || /permission/i.test(String(res.error?.message))) return fail(403, "missing_scope", `This key doesn't have the '${scope}' scope.`);
      // Better Auth answers "not found" when a real key lacks the asked permission; check the key alone to tell the two apart.
      if (code === "KEY_NOT_FOUND") {
        const bare = await auth.api.verifyApiKey({ body: { key } }).catch(() => null);
        if (bare?.valid) return fail(403, "missing_scope", `This key doesn't have the '${scope}' scope.`);
      }
      if (/EXPIRED/i.test(code)) return fail(401, "expired_api_key", "This API key has expired.");
      if (/DISABLED/i.test(code)) return fail(401, "revoked_api_key", "This API key has been revoked.");
      return fail(401, "invalid_api_key", "That API key isn't valid.");
    }
    const meta = (res.key.metadata ?? {}) as { schoolId?: string };
    if (!meta.schoolId) return fail(403, "no_school", "This key isn't tied to a school. Create keys from Settings > Developers.");
    const ctx = await buildCtx(res.key.referenceId, meta.schoolId, "");
    if (!ctx || ctx.school.id !== meta.schoolId) return fail(403, "owner_no_access", "The person who made this key no longer has access to this school.");
    const need = API_SCOPES[scope].perms;
    if (need.length && !need.some((p) => ctx.perms.has(p))) return fail(403, "owner_lacks_permission", "The person who made this key isn't allowed to do this (their role, a restriction or a switched-off feature).");
    if (scope.endsWith(":write") && ctx.readOnly) return fail(403, "read_only", ctx.readOnly);
    try {
      const params = (routeCtx ? await routeCtx.params : {}) as P;
      const scopes = fromPermissions(res.key.permissions as Record<string, string[]> | null);
      const out = await handler(req, { ctx, url: new URL(req.url), keyId: res.key.id, scopes, params });
      if (out instanceof Response) return out;
      if (scope.endsWith(":write")) await audit(ctx, `api.${scope}`, "api_key", res.key.id, { path: new URL(req.url).pathname });
      return Response.json(out, { status: req.method === "POST" ? 201 : 200, headers: { "cache-control": "no-store" } });
    } catch (e) {
      if (e instanceof ApiError) return fail(e.status, e.code, e.message);
      if (e instanceof ZodError) return fail(422, "invalid_request", e.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; "));
      if (e instanceof Forbidden) return fail(403, "forbidden", e.message);
      if (e instanceof UserError) return fail(422, "rejected", e.message);
      console.error(e);
      return fail(500, "server_error", "Something went wrong. It has been logged.");
    }
  };
}

/** limit (1–100, default 50) and offset from the query string. */
export function page(url: URL) {
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit")) || 50));
  const offset = Math.max(0, Number(url.searchParams.get("offset")) || 0);
  return { limit, offset };
}

export const list = <T>(data: T[], p: { limit: number; offset: number }, total: number) =>
  ({ data, pagination: { limit: p.limit, offset: p.offset, total, hasMore: p.offset + data.length < total } });

export async function jsonBody(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new ApiError(400, "invalid_json", "The request body must be JSON.");
  }
}

export const uuidParam = (v: string | null, name: string) => {
  if (v == null || v === "") return undefined;
  if (!/^[0-9a-f-]{36}$/i.test(v)) throw new ApiError(422, "invalid_request", `${name} must be a UUID.`);
  return v;
};
