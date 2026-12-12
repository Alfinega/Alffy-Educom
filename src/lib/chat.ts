import "server-only";
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { db, schema as s } from "@/db";
import type { Ctx } from "./auth";
import { canStartChat, type ChatPerson } from "./community-rules";
import { members, minorIds } from "./people";
import { activeYear } from "./queries";
import { sealFor, unsealFor } from "./totp";

export const sealMessage = (t: string) => sealFor("chat", t);
export function openMessage(t: string) {
  try { return unsealFor("chat", t); } catch { return "[message can't be read]"; }
}

/** Everyone in the school and the class links that decide who may start a chat with whom. */
export async function chatGraph(schoolId: string) {
  const people = await members(schoolId);
  const year = await activeYear(schoolId);
  const streams = await db.select({ id: s.streams.id }).from(s.streams).where(eq(s.streams.schoolId, schoolId));
  const enrol = year ? await db.select({ user: s.students.userId, studentId: s.students.id, stream: s.enrolments.streamId }).from(s.enrolments)
    .innerJoin(s.students, eq(s.students.id, s.enrolments.studentId)).where(and(eq(s.enrolments.yearId, year.id), eq(s.enrolments.status, "active"))) : [];
  const teach = await db.select({ user: s.memberships.userId, stream: s.teachingAssignments.streamId }).from(s.teachingAssignments)
    .innerJoin(s.memberships, eq(s.memberships.id, s.teachingAssignments.membershipId)).where(eq(s.memberships.schoolId, schoolId));
  const kids = await db.select({ parent: s.guardians.userId, studentId: s.studentGuardians.studentId }).from(s.studentGuardians)
    .innerJoin(s.guardians, eq(s.guardians.id, s.studentGuardians.guardianId)).where(and(eq(s.guardians.schoolId, schoolId), isNotNull(s.guardians.userId)));
  const studentStream = new Map(enrol.filter((e) => e.user).map((e) => [e.user!, e.stream]));
  const streamOfStudent = new Map(enrol.map((e) => [e.studentId, e.stream]));
  const staffStreams = (u: string) => {
    const p = people.get(u);
    if (p?.role === "hod") return new Set(streams.map((x) => x.id)); // an HOD oversees their subject in every class
    return new Set(teach.filter((t) => t.user === u).map((t) => t.stream));
  };
  const childStreams = (u: string) => new Set(kids.filter((k) => k.parent === u).map((k) => streamOfStudent.get(k.studentId)).filter((x): x is string => !!x));
  const minors = await minorIds(schoolId, [...people.keys()]);

  function allowed(a: string, b: string) {
    const pa = people.get(a), pb = people.get(b);
    if (!pa || !pb) return false;
    const A: ChatPerson = { userId: a, role: pa.role }, B: ChatPerson = { userId: b, role: pb.role };
    const staff = (p: ChatPerson) => p.role === "staff" || p.role === "hod";
    const [st, other] = staff(A) ? [A, B] : [B, A];
    const ss = staff(st) ? staffStreams(st.userId) : new Set<string>();
    const sStream = studentStream.get(other.userId);
    return canStartChat(A, B, {
      teaches: staff(st) && other.role === "student" && !!sStream && ss.has(sStream),
      teachesChildOf: staff(st) && other.role === "parent" && [...childStreams(other.userId)].some((x) => ss.has(x)),
      sameClass: A.role === "student" && B.role === "student" && !!studentStream.get(a) && studentStream.get(a) === studentStream.get(b),
    });
  }
  return { people, allowed, minors, staffStreams, studentStream };
}

/** Conversations the user is in, newest activity first. */
export async function myConversations(ctx: Ctx) {
  const rows = await db.select({ c: s.conversations, m: s.conversationMembers }).from(s.conversationMembers)
    .innerJoin(s.conversations, eq(s.conversations.id, s.conversationMembers.conversationId))
    .where(and(eq(s.conversationMembers.userId, ctx.user.id), eq(s.conversations.schoolId, ctx.school.id)));
  return rows;
}

export async function membersOf(conversationIds: string[]) {
  if (!conversationIds.length) return [];
  return db.select({ conversationId: s.conversationMembers.conversationId, userId: s.conversationMembers.userId, name: s.users.name }).from(s.conversationMembers)
    .innerJoin(s.users, eq(s.users.id, s.conversationMembers.userId)).where(inArray(s.conversationMembers.conversationId, conversationIds));
}
