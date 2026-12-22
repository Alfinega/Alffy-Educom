/* Plagiarism checks within one school (C-EDU-056): a submission is compared with other written answers to the same
   subject in the same school over the last year. Nothing leaves EDUCOM; teachers see the score and the closest answers. */
import { and, eq, gt, inArray, ne } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { matches } from "@/lib/moderation-rules";

type Sim = NonNullable<(typeof s.submissions.$inferSelect)["similarity"]>;
const LOOKBACK_DAYS = 365;
const MAX_COMPARE = 600;

export async function checkSubmission(submissionId: string) {
  const [row] = await db.select({ sub: s.submissions, a: s.assignments }).from(s.submissions).innerJoin(s.assignments, eq(s.assignments.id, s.submissions.assignmentId)).where(eq(s.submissions.id, submissionId));
  if (!row) return null;
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400_000);
  const others = await db.select({ id: s.submissions.id, body: s.submissions.body, studentId: s.submissions.studentId, assignmentId: s.submissions.assignmentId, similarity: s.submissions.similarity })
    .from(s.submissions).innerJoin(s.assignments, eq(s.assignments.id, s.submissions.assignmentId))
    .where(and(eq(s.assignments.schoolId, row.a.schoolId), eq(s.assignments.subjectId, row.a.subjectId), gt(s.submissions.submittedAt, since), ne(s.submissions.studentId, row.sub.studentId)))
    .limit(MAX_COMPARE);
  const found = matches({ id: row.sub.id, body: row.sub.body }, others, 5);
  const now = new Date().toISOString();
  const sim: Sim = { checkedAt: now, matches: found.map((m) => ({ submissionId: m.other.id, studentId: m.other.studentId, assignmentId: m.other.assignmentId, score: Math.round(m.score * 100) / 100 })) };
  await db.update(s.submissions).set({ similarity: sim }).where(eq(s.submissions.id, row.sub.id));
  // The match works both ways, so the earlier answer shows it too.
  for (const m of found) {
    const prev = m.other.similarity?.matches.filter((x) => x.submissionId !== row.sub.id) ?? [];
    const mine = { submissionId: row.sub.id, studentId: row.sub.studentId, assignmentId: row.sub.assignmentId, score: Math.round(m.score * 100) / 100 };
    const list = [...prev, mine].sort((x, y) => y.score - x.score).slice(0, 5);
    await db.update(s.submissions).set({ similarity: { checkedAt: now, matches: list } }).where(eq(s.submissions.id, m.other.id));
  }
  // An edited answer that no longer matches is dropped from the others' lists.
  const stale = others.filter((o) => o.similarity?.matches.some((x) => x.submissionId === row.sub.id) && !found.some((f) => f.other.id === o.id));
  for (const o of stale) await db.update(s.submissions).set({ similarity: { checkedAt: now, matches: o.similarity!.matches.filter((x) => x.submissionId !== row.sub.id) } }).where(eq(s.submissions.id, o.id));
  return sim;
}

/** Names and assignments for the matches a teacher is shown. Names only for students in a class the teacher can already see. */
export async function describeMatches(subs: { similarity: Sim | null }[], visibleStudents: Set<string>) {
  const ids = [...new Set(subs.flatMap((x) => x.similarity?.matches ?? []).map((m) => m.studentId))];
  const aIds = [...new Set(subs.flatMap((x) => x.similarity?.matches ?? []).map((m) => m.assignmentId))];
  const [st, as] = await Promise.all([
    ids.length ? db.select({ id: s.students.id, first: s.students.firstName, last: s.students.lastName }).from(s.students).where(inArray(s.students.id, ids)) : [],
    aIds.length ? db.select({ id: s.assignments.id, title: s.assignments.title }).from(s.assignments).where(inArray(s.assignments.id, aIds)) : [],
  ]);
  const name = new Map(st.map((x) => [x.id, `${x.first} ${x.last}`]));
  const title = new Map(as.map((x) => [x.id, x.title]));
  return (m: Sim["matches"][number]) => `${Math.round(m.score * 100)}% matching wording with ${visibleStudents.has(m.studentId) ? name.get(m.studentId) ?? "a student" : "a student in another class"}${title.get(m.assignmentId) ? ` (“${title.get(m.assignmentId)}”)` : ""}`;
}
