import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { isValidRole, type Role } from "@/lib/permissions";

export async function getSession() {
  return auth.api.getSession({ headers: await headers() });
}

// Guard for protected layouts: signed in (+ optional role allowlist).
export async function requireSession(allowed?: Role[]) {
  const session = await getSession();
  if (!session?.user) redirect("/signin");
  const role = session.user.role;
  if (!role || !isValidRole(role)) redirect("/signin");
  if (allowed && !allowed.includes(role as Role)) redirect("/");
  return session;
}
