import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema as s } from "@/db";

/** Chats a case may ask to open: those the case's student is in, or a guardian of that student is in. */
export async function caseConversations(studentId: string | null, schoolId: string) {
  if (!studentId) return [];
  const st = await db.query.students.findFirst({ where: and(eq(s.students.id, studentId), eq(s.students.schoolId, schoolId)) });
  const guardians = await db.select({ u: s.guardians.userId }).from(s.studentGuardians).innerJoin(s.guardians, eq(s.guardians.id, s.studentGuardians.guardianId)).where(eq(s.studentGuardians.studentId, studentId));
  const users = [st?.userId, ...guardians.map((g) => g.u)].filter((x): x is string => !!x);
  if (!users.length) return [];
  return db.selectDistinct({ id: s.conversations.id, title: s.conversations.title, kind: s.conversations.kind }).from(s.conversationMembers)
    .innerJoin(s.conversations, eq(s.conversations.id, s.conversationMembers.conversationId))
    .where(and(inArray(s.conversationMembers.userId, users), eq(s.conversations.schoolId, schoolId)));
}
