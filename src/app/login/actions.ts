"use server";
import { redirect } from "next/navigation";
import { and, eq, isNull } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { createSession, destroySession, requireCtx } from "@/lib/auth";
import { verifyPassword } from "@/lib/password";
import { loginSchema } from "@/lib/validation";
import { audit } from "@/lib/audit";
import type { FormState } from "@/components/action-form";

export async function login(_: FormState, fd: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: "Enter your email and password." };
  const user = await db.query.users.findFirst({ where: and(eq(s.users.email, parsed.data.email), isNull(s.users.deletedAt)) });
  // Same message and similar timing whether or not the account exists.
  const ok = await verifyPassword(parsed.data.password, user?.passwordHash ?? "scrypt$AAAAAAAAAAAAAAAAAAAAAA==$AAAA");
  if (!user || !ok) return { error: "That email and password don't match." };
  const m = await db.query.memberships.findFirst({ where: eq(s.memberships.userId, user.id) });
  const schoolId = m?.schoolId ?? (user.systemRole ? (await db.query.schools.findFirst())?.id ?? null : null);
  if (!schoolId) return { error: "Your account isn't linked to a school yet." };
  await createSession(user.id, schoolId);
  await audit({ user: { id: user.id }, school: { id: schoolId } }, "auth.login", "user", user.id);
  redirect("/");
}

export async function logout() {
  await destroySession();
  redirect("/login");
}

/** One login, many schools (decision 22): switch the active school for this session. */
export async function switchSchool(fd: FormData) {
  const ctx = await requireCtx();
  const schoolId = String(fd.get("schoolId"));
  if (!ctx.allSchools.some((x) => x.id === schoolId) && !ctx.user.systemRole) return;
  await db.update(s.sessions).set({ activeSchoolId: schoolId }).where(eq(s.sessions.id, ctx.sessionId));
  redirect("/");
}
