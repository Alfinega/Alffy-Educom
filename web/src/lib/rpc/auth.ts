import "server-only";
import { Code, ConnectError, createContextKey, type HandlerContext, type Interceptor } from "@connectrpc/connect";
import { ZodError } from "zod";
import { and, eq, isNull, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { auth } from "../better-auth";
import { buildCtx, Forbidden, runAsApiKey, type Ctx } from "../auth";
import { audit } from "../audit";
import { UserError } from "../errors";
import { API_SCOPES, toPermissions, type ApiScope } from "../api-scopes";
import { apiPlansOf } from "../platform-pay";
import { API_PLAN_LABEL, currentApiPlan, kampalaDay } from "../platform-pay-rules";

export { METHOD_SCOPES } from "./scopes";
import { METHOD_SCOPES } from "./scopes";

export type KeyCall = { ctx: Ctx; keyId: string; scope: ApiScope };
const kCall = createContextKey<KeyCall | null>(null);

/** The checked key and EDUCOM context for this call. Set by keyInterceptor. */
export function callOf(hc: HandlerContext): KeyCall {
  const c = hc.values.get(kCall);
  if (!c) throw new ConnectError("No API key on this call.", Code.Unauthenticated);
  return c;
}

const err = (code: Code, reason: string, message: string) => new ConnectError(message, code, { "educom-error": reason });

function keyFrom(h: Headers) {
  const a = h.get("authorization");
  if (a?.toLowerCase().startsWith("bearer ")) return a.slice(7).trim();
  return h.get("x-api-key")?.trim() || null;
}

async function checkKey(h: Headers, scope: ApiScope): Promise<KeyCall> {
  const key = keyFrom(h);
  if (!key) throw err(Code.Unauthenticated, "missing_api_key", "Send your API key as 'Authorization: Bearer <key>'.");
  const res = await auth.api.verifyApiKey({ body: { key, permissions: toPermissions([scope]) } }).catch(() => null);
  if (!res) throw err(Code.Unauthenticated, "invalid_api_key", "That API key isn't valid.");
  if (!res.valid || !res.key) {
    const code = String(res.error?.code ?? "");
    if (/RATE/i.test(code)) throw err(Code.ResourceExhausted, "rate_limited", "Too many requests for this key. The limit is 120 a minute.");
    const noScope = () => err(Code.PermissionDenied, "missing_scope", `This key doesn't have the '${scope}' scope.`);
    if (/PERMISSION|SCOPE|UNAUTHORIZED_TO/i.test(code) || /permission/i.test(String(res.error?.message))) throw noScope();
    // Better Auth answers "not found" when a real key lacks the asked permission; check the key alone to tell the two apart.
    if (code === "KEY_NOT_FOUND" && (await auth.api.verifyApiKey({ body: { key } }).catch(() => null))?.valid) throw noScope();
    if (/EXPIRED/i.test(code)) throw err(Code.Unauthenticated, "expired_api_key", "This API key has expired.");
    if (/DISABLED/i.test(code)) throw err(Code.Unauthenticated, "revoked_api_key", "This API key has been revoked.");
    throw err(Code.Unauthenticated, "invalid_api_key", "That API key isn't valid.");
  }
  const meta = res.key.metadata as { schoolId?: string; providerId?: string } | null;
  const schoolId = meta?.schoolId;
  if (!schoolId) throw err(Code.PermissionDenied, "no_school", "This key isn't tied to a school. Make keys in EDUCOM under Developer API.");
  if (meta?.providerId) {
    // A provider's key works only while EDUCOM approves the provider and the school keeps it connected (C-EDU-057).
    const [link] = await db.select({ status: s.providers.status }).from(s.providerLinks).innerJoin(s.providers, eq(s.providers.id, s.providerLinks.providerId))
      .where(and(eq(s.providerLinks.apiKeyId, res.key.id), eq(s.providerLinks.schoolId, schoolId), eq(s.providerLinks.providerId, meta.providerId), isNull(s.providerLinks.revokedAt)));
    if (!link) throw err(Code.Unauthenticated, "revoked_api_key", "The school has disconnected this provider.");
    if (link.status !== "approved") throw err(Code.PermissionDenied, "provider_suspended", "EDUCOM has suspended this provider.");
  }
  const ctx = await buildCtx(res.key.referenceId, schoolId, "");
  if (!ctx || ctx.school.id !== schoolId) throw err(Code.PermissionDenied, "owner_no_access", "The person who made this key no longer has access to this school.");
  const need = API_SCOPES[scope].perms;
  if (need.length && !need.some((p) => ctx.perms.has(p))) throw err(Code.PermissionDenied, "owner_lacks_permission", "The person who made this key isn't allowed to do this (their role, a restriction or a switched-off feature).");
  if (!scope.endsWith(":read") && ctx.readOnly) throw err(Code.PermissionDenied, "read_only", ctx.readOnly);
  // The school's API plan sets how many calls its keys may make in a Kampala day (C-EDU-079). Every checked call counts.
  const plan = currentApiPlan(ctx.school.settings.api);
  const daily = (await apiPlansOf())[plan.code].daily;
  const [u] = await db.insert(s.apiUsage).values({ schoolId, day: kampalaDay(), calls: 1 })
    .onConflictDoUpdate({ target: [s.apiUsage.schoolId, s.apiUsage.day], set: { calls: sql`${s.apiUsage.calls} + 1` } }).returning({ calls: s.apiUsage.calls });
  if (u.calls > daily) throw err(Code.ResourceExhausted, "daily_limit", `This school's ${API_PLAN_LABEL[plan.code]} API plan allows ${daily.toLocaleString("en-GB")} calls a day, and today's are used up. The count starts again at midnight Kampala time; a bigger plan can be bought under Billing.`);
  return { ctx, keyId: res.key.id, scope };
}

/**
 * Checks the API key with Better Auth (hash lookup, enabled, expiry, rate limit, scope), builds the same
 * EDUCOM context a signed-in person gets (so roles, strikes and kill switches still apply), maps app
 * errors to Connect codes, and audits writes.
 */
export const keyInterceptor: Interceptor = (next) => async (req) => {
  const scope = METHOD_SCOPES[`${req.service.typeName}/${req.method.name}`];
  if (!scope) throw err(Code.Unimplemented, "unknown_method", "No such method.");
  const call = await checkKey(req.header, scope);
  req.contextValues.set(kCall, call);
  try {
    const res = await runAsApiKey(call.ctx, () => next(req));
    if (!scope.endsWith(":read")) await audit(call.ctx, `api.${scope}`, "api_key", call.keyId, { method: req.method.name });
    return res;
  } catch (e) {
    if (e instanceof ConnectError) throw e;
    if (e instanceof ZodError) throw err(Code.InvalidArgument, "invalid_request", e.issues.map((i) => `${i.path.join(".") || "request"}: ${i.message}`).join("; "));
    if (e instanceof Forbidden) throw err(Code.PermissionDenied, "forbidden", e.message);
    if (e instanceof UserError) throw err(Code.FailedPrecondition, "rejected", e.message);
    console.error(e);
    throw err(Code.Internal, "server_error", "Something went wrong. It has been logged.");
  }
};

export const invalid = (message: string) => err(Code.InvalidArgument, "invalid_request", message);
export const notFound = (message: string) => err(Code.NotFound, "not_found", message);

export function uuid(v: string | undefined, name: string, required = false) {
  if (v == null || v === "") {
    if (required) throw invalid(`${name} is required.`);
    return undefined;
  }
  if (!/^[0-9a-f-]{36}$/i.test(v)) throw invalid(`${name} must be a UUID.`);
  return v;
}

export function page(p?: { limit: number; offset: number }) {
  return { limit: Math.min(100, Math.max(1, p?.limit || 50)), offset: Math.max(0, p?.offset || 0) };
}

export const pageInfo = (p: { limit: number; offset: number }, returned: number, total: number) =>
  ({ limit: p.limit, offset: p.offset, total, hasMore: p.offset + returned < total });
