import "server-only";
import { randomUUID } from "node:crypto";
import { auth } from "../better-auth";
import { db, schema as s } from "@/db";
import { toPermissions, type ApiScope } from "../api-scopes";
import { underLimit } from "../email-sign-in";
import { CODE_TTL, LABEL, TOKEN_DAYS, pkceOk, redirectOk, seal, unseal } from "./rules";

/* OAuth 2.1 for the MCP server (C-EDU-107): discovery, client registration, the code and the token. See ./rules.ts. */

export const base = () => (process.env.BETTER_AUTH_URL || "https://educom.alfinega.com").replace(/\/$/, "");
export const mcpResource = () => `${base()}/api/mcp`;
const secret = () => {
  const v = process.env.BETTER_AUTH_SECRET;
  if (!v) throw new Error("BETTER_AUTH_SECRET is not set");
  return v;
};

export type OAuthClient = { n: string; r: string[] };
export type OAuthRequest = { c: string; r: string; st?: string; ch: string; sc: string };
type OAuthCode = { c: string; r: string; ch: string; u: string; sch: string; sc: ApiScope[]; n: string; j: string };

export const metadata = () => ({
  issuer: base(),
  authorization_endpoint: `${base()}/oauth/authorize`,
  token_endpoint: `${base()}/api/oauth/token`,
  registration_endpoint: `${base()}/api/oauth/register`,
  response_types_supported: ["code"],
  grant_types_supported: ["authorization_code"],
  code_challenge_methods_supported: ["S256"],
  token_endpoint_auth_methods_supported: ["none"],
  service_documentation: `${base()}/developers#mcp`,
});
export const resourceMetadata = () => ({
  resource: mcpResource(),
  authorization_servers: [base()],
  bearer_methods_supported: ["header"],
  resource_name: "EDUCOM",
  resource_documentation: `${base()}/developers#mcp`,
});

/** Dynamic client registration (RFC 7591). The client id carries its name and return addresses, signed; nothing is stored. */
export function registerClient(body: Record<string, unknown>) {
  const uris = Array.isArray(body.redirect_uris) ? body.redirect_uris.map(String) : [];
  if (!uris.length || uris.length > 10 || !uris.every(redirectOk)) return { error: "invalid_redirect_uri", error_description: "EDUCOM's sign-in is for Claude only (claude.ai). Other AI apps can connect with an API key." };
  const name = "Claude";
  const client: OAuthClient = { n: name, r: uris };
  const client_id = seal(client, secret(), LABEL.client, 3650 * 86_400);
  return { client_id, client_name: name, redirect_uris: uris, token_endpoint_auth_method: "none", grant_types: ["authorization_code"], response_types: ["code"], client_id_issued_at: Math.floor(Date.now() / 1000) };
}
export const readClient = (clientId: string) => unseal<OAuthClient>(clientId, secret(), LABEL.client);

/** Checks an authorisation request and seals it for the consent page. Returns an error to show, or to send back to the client. */
export function checkAuthorize(q: URLSearchParams): { request: string; client: OAuthClient } | { error: string; redirect?: string } {
  const client = readClient(q.get("client_id") ?? "");
  const redirect = q.get("redirect_uri") ?? "";
  if (!client) return { error: "This app isn't registered with EDUCOM. Connect it again from the app." };
  if (!client.r.includes(redirect)) return { error: "This app asked to return to an address it didn't register." };
  const back = (code: string) => `${redirect}${redirect.includes("?") ? "&" : "?"}error=${code}${q.get("state") ? `&state=${encodeURIComponent(q.get("state")!)}` : ""}&iss=${encodeURIComponent(base())}`;
  if (q.get("response_type") !== "code") return { error: "unsupported_response_type", redirect: back("unsupported_response_type") };
  if (q.get("code_challenge_method") !== "S256" || !q.get("code_challenge")) return { error: "invalid_request", redirect: back("invalid_request") };
  const resource = q.get("resource");
  if (resource && resource.replace(/\/$/, "") !== mcpResource()) return { error: "invalid_target", redirect: back("invalid_target") };
  const req: OAuthRequest = { c: q.get("client_id")!, r: redirect, st: q.get("state") ?? undefined, ch: q.get("code_challenge")!, sc: q.get("scope") ?? "" };
  return { request: seal(req, secret(), LABEL.request, 1800), client };
}
export const readRequest = (token: string) => unseal<OAuthRequest>(token, secret(), LABEL.request);

/** After the person approves: a single-use code for the client, and the address to send them back to. */
export function issueCode(req: OAuthRequest, client: OAuthClient, userId: string, schoolId: string, scopes: ApiScope[]) {
  const code = seal({ c: req.c, r: req.r, ch: req.ch, u: userId, sch: schoolId, sc: scopes, n: client.n, j: randomUUID() } satisfies OAuthCode, secret(), LABEL.code, CODE_TTL);
  return `${req.r}${req.r.includes("?") ? "&" : "?"}code=${encodeURIComponent(code)}${req.st ? `&state=${encodeURIComponent(req.st)}` : ""}&iss=${encodeURIComponent(base())}`;
}
export function denyUrl(req: OAuthRequest) {
  return `${req.r}${req.r.includes("?") ? "&" : "?"}error=access_denied${req.st ? `&state=${encodeURIComponent(req.st)}` : ""}&iss=${encodeURIComponent(base())}`;
}

type TokenError = { error: string; error_description: string; status: number };
/** The token endpoint: checks the code, the PKCE verifier and the return address, then makes an EDUCOM API key for the person. */
export async function exchangeCode(f: URLSearchParams): Promise<{ access_token: string; token_type: "Bearer"; expires_in: number; scope: string } | TokenError> {
  const bad = (error: string, error_description: string, status = 400): TokenError => ({ error, error_description, status });
  if (f.get("grant_type") !== "authorization_code") return bad("unsupported_grant_type", "Only authorization_code is supported.");
  const c = unseal<OAuthCode>(f.get("code") ?? "", secret(), LABEL.code);
  if (!c) return bad("invalid_grant", "The code is wrong or has expired. Connect again.");
  if (f.get("client_id") && f.get("client_id") !== c.c) return bad("invalid_grant", "The code was issued to another app.");
  if ((f.get("redirect_uri") ?? c.r) !== c.r) return bad("invalid_grant", "The return address doesn't match.");
  if (!pkceOk(f.get("code_verifier") ?? "", c.ch)) return bad("invalid_grant", "The code verifier doesn't match.");
  const resource = f.get("resource");
  if (resource && resource.replace(/\/$/, "") !== mcpResource()) return bad("invalid_target", "This server only gives tokens for its MCP server.");
  if (!(await underLimit(`oauth-code:${c.j}`, 1, CODE_TTL * 2))) return bad("invalid_grant", "This code was already used. Connect again.");
  const key = await auth.api.createApiKey({
    body: { name: `AI agent: ${c.n}`.slice(0, 80), userId: c.u, permissions: toPermissions(c.sc), metadata: { schoolId: c.sch, oauthClient: c.n }, expiresIn: TOKEN_DAYS * 86_400 },
  });
  await db.insert(s.auditLogs).values({ schoolId: c.sch, userId: c.u, action: "api_key.create", entity: "api_key", entityId: key.id, meta: { name: `AI agent: ${c.n}`, scopes: c.sc, via: "oauth", days: TOKEN_DAYS } });
  return { access_token: key.key, token_type: "Bearer", expires_in: TOKEN_DAYS * 86_400, scope: c.sc.join(" ") };
}
