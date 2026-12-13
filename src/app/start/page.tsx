import { redirect } from "next/navigation";
import { getCtx } from "@/lib/auth";

/** Where signed-in people land: the portal for parents and students, the dashboard for everyone else. */
export default async function Start() {
  const ctx = await getCtx();
  redirect(ctx ? (ctx.perms.has("portal") && !ctx.perms.has("students.view") ? "/portal" : "/dashboard") : "/login");
}
