"use server";
import { redirect } from "next/navigation";
import { requireCtx } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { API_SCOPES, SCOPE_IDS, type ApiScope } from "@/lib/api-scopes";
import { denyUrl, issueCode, readClient, readRequest } from "@/lib/oauth/server";
import { grantableScopes } from "./grantable";

/** The person's answer on the Claude consent page (C-EDU-107). Approving sends Claude a single-use code; nothing else changes until Claude trades it for a key. */
export async function answerConsent(fd: FormData) {
  const token = String(fd.get("req") ?? "");
  const req = readRequest(token);
  const client = req && readClient(req.c);
  if (!req || !client) redirect(`/oauth/consent?error=${encodeURIComponent("This sign-in has expired. Start again from Claude.")}`);
  if (fd.get("answer") !== "approve") redirect(denyUrl(req));
  const ctx = await requireCtx();
  if (ctx.impersonation) redirect(`/oauth/consent?error=${encodeURIComponent("Claude can't be connected during a support session.")}`);
  const allowed = new Set(grantableScopes(ctx));
  const picked = fd.getAll("scopes").map(String).filter((x): x is ApiScope => (SCOPE_IDS as string[]).includes(x) && allowed.has(x as ApiScope));
  if (!picked.length) redirect(`/oauth/consent?req=${encodeURIComponent(token)}&none=1`);
  await audit(ctx, "oauth.approve", "oauth_client", client.n, { scopes: picked, labels: picked.map((p) => API_SCOPES[p].label) });
  redirect(issueCode(req, client, ctx.user.id, ctx.school.id, picked));
}
