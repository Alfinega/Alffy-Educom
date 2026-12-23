import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getCtx } from "@/lib/auth";
import { RESUME_COOKIE } from "@/lib/oauth/http";

/** Where signed-in people land: EDUCOM staff on the platform console, parents and students on the portal, everyone else on their dashboard.
 *  Someone who was connecting Claude goes back to that consent page first (C-EDU-107). */
export default async function Start() {
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  if ((await cookies()).get(RESUME_COOKIE)?.value?.startsWith("/oauth/consent?")) redirect("/oauth/resume");
  if (ctx.user.systemRole && !ctx.impersonation) redirect("/platform");
  redirect(ctx.perms.has("portal") && !ctx.perms.has("students.view") ? "/portal" : "/dashboard");
}
