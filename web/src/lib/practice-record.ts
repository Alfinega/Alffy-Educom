import "server-only";
import { and, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { practicePoints } from "./practice-rules";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Keeps one practice answer and gives its points, once per question and student (C-EDU-118). Runs inside the answer's own transaction. */
export async function recordPractice(tx: Tx, v: { schoolId: string; userId: string; questionId: string; correct: boolean }) {
  const mine = and(eq(s.practiceAttempts.userId, v.userId), eq(s.practiceAttempts.schoolId, v.schoolId), eq(s.practiceAttempts.key, v.questionId));
  const before = await tx.select({ id: s.practiceAttempts.id }).from(s.practiceAttempts).where(mine).limit(1);
  await tx.insert(s.practiceAttempts).values({ schoolId: v.schoolId, userId: v.userId, key: v.questionId, correct: v.correct, code: "" });
  if (!v.correct) return 0;
  // The primary key makes a second right answer, or two at once in two rounds, count only the first time.
  const won = await tx.insert(s.practiceSolves).values({ schoolId: v.schoolId, userId: v.userId, key: v.questionId, points: practicePoints(true, before.length > 0) }).onConflictDoNothing().returning({ points: s.practiceSolves.points });
  return won[0]?.points ?? 0;
}
