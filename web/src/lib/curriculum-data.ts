import "server-only";
import { and, asc, eq, inArray, type SQL } from "drizzle-orm";
import { db, schema as s } from "@/db";

export type TopicWithOutcomes = typeof s.curriculumTopics.$inferSelect & { outcomes: (typeof s.learningOutcomes.$inferSelect)[] };

/** A school's topics with their learning outcomes, in term and sheet order. */
export async function topicsWithOutcomes(schoolId: string, filter: { subjectId?: string | null; levelId?: string | null } = {}): Promise<TopicWithOutcomes[]> {
  const where: SQL[] = [eq(s.curriculumTopics.schoolId, schoolId)];
  if (filter.subjectId) where.push(eq(s.curriculumTopics.subjectId, filter.subjectId));
  if (filter.levelId) where.push(eq(s.curriculumTopics.levelId, filter.levelId));
  const topics = await db.select().from(s.curriculumTopics).where(and(...where)).orderBy(asc(s.curriculumTopics.term), asc(s.curriculumTopics.sortOrder), asc(s.curriculumTopics.title));
  if (!topics.length) return [];
  const outcomes = await db.select().from(s.learningOutcomes).where(inArray(s.learningOutcomes.topicId, topics.map((t) => t.id))).orderBy(asc(s.learningOutcomes.sortOrder));
  const by = Map.groupBy(outcomes, (o) => o.topicId);
  return topics.map((t) => ({ ...t, outcomes: by.get(t.id) ?? [] }));
}
