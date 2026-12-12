import { redirect } from "next/navigation";
import { getCtx } from "@/lib/auth";

export default async function Home() {
  const ctx = await getCtx();
  redirect(ctx ? (ctx.perms.has("portal") && ctx.perms.size === 1 ? "/portal" : "/dashboard") : "/login");
}
