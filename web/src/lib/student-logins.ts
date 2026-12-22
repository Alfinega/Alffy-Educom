import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { db, schema as s, type Tx } from "@/db";
import { createUserWithPassword, setPassword } from "./credentials";
import { tempPassword } from "./authority";
import { sealStarting } from "./pii";
import { placeholderEmail, studentUsername } from "./student-login-rules";

/* Every student gets a login the moment they are added (C-EDU-052): username from the school code and admission number,
   a starting password the school can print, changed at first sign-in. Under-13s without a parent's consent on record
   are still refused at sign-in by loginBlock (C-EDU-034). */

type Stu = { id: string; schoolId: string; admissionNo: string; firstName: string; lastName: string; userId: string | null };

async function freeUsername(q: Tx | typeof db, base: string) {
  for (let i = 0; i < 50; i++) {
    const name = i ? `${base}_${i + 1}` : base;
    const taken = await q.query.users.findFirst({ where: eq(s.users.username, name), columns: { id: true } });
    if (!taken) return name;
  }
  throw new Error("No free username");
}

/** Makes the student's login if they have none. Returns the username and starting password, or null if they had one. */
export async function ensureStudentLogin(tx: Tx, st: Stu, schoolCode: string): Promise<{ username: string; password: string; userId: string } | null> {
  if (st.userId) return null;
  const username = await freeUsername(tx, studentUsername(schoolCode, st.admissionNo));
  const password = tempPassword();
  const user = await createUserWithPassword({ email: placeholderEmail(username), name: `${st.firstName} ${st.lastName}` }, password, tx);
  await tx.update(s.users).set({ username, displayUsername: username, startingPassword: sealStarting(password) }).where(eq(s.users.id, user.id));
  await tx.insert(s.memberships).values({ userId: user.id, schoolId: st.schoolId, role: "student" });
  const done = await tx.update(s.students).set({ userId: user.id }).where(and(eq(s.students.id, st.id), isNull(s.students.userId))).returning({ id: s.students.id });
  if (!done.length) throw new Error("Student already has a login");
  return { username, password, userId: user.id };
}

/** A new starting password for a student who lost theirs or never signed in. Ends their sessions. */
export async function resetStartingPassword(userId: string) {
  const password = tempPassword();
  await db.transaction(async (tx) => {
    await setPassword(userId, password, tx);
    await tx.update(s.users).set({ mustChangePassword: true, startingPassword: sealStarting(password), failedLogins: 0, lockedUntil: null }).where(eq(s.users.id, userId));
    await tx.delete(s.sessions).where(eq(s.sessions.userId, userId));
  });
  return password;
}

/** Gives every student in the school who has no login one now (for students added before this change). */
export async function backfillStudentLogins(schoolId: string, limit = 500) {
  const school = await db.query.schools.findFirst({ where: eq(s.schools.id, schoolId), columns: { code: true } });
  if (!school) return 0;
  const missing = await db.select().from(s.students).where(and(eq(s.students.schoolId, schoolId), isNull(s.students.userId), isNull(s.students.deletedAt))).limit(limit);
  let made = 0;
  for (const st of missing) {
    if (st.status === "withdrawn" || st.status === "draft" || st.status === "graduated") continue;
    await db.transaction(async (tx) => { if (await ensureStudentLogin(tx, st, school.code)) made++; });
  }
  return made;
}
