import "server-only";
import { and, asc, eq, gt } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { classResults } from "./results";
import { promotionDecision } from "./grading";
import { activeYear, streamsOf } from "./queries";
import type { SchoolSettings } from "@/db/schema";

/** Proposed decisions for one stream, from the active year's published results averaged across its terms. */
export async function proposePromotion(schoolId: string, streamId: string, settings: SchoolSettings) {
  const year = await activeYear(schoolId);
  if (!year) return null;
  const terms = await db.select({ id: s.terms.id }).from(s.terms).where(eq(s.terms.yearId, year.id));
  const streams = await streamsOf(schoolId);
  const stream = streams.find((x) => x.id === streamId);
  if (!stream) return null;
  const results = await classResults(schoolId, streamId, terms.map((t) => t.id), year.id, settings.grading.scale);
  const nextYear = await db.query.academicYears.findFirst({
    where: and(eq(s.academicYears.schoolId, schoolId), gt(s.academicYears.startsOn, year.startsOn)), orderBy: asc(s.academicYears.startsOn),
  });
  const nextLevelStreams = streams.filter((x) => x.sortOrder === stream.sortOrder + 1);
  const target = nextLevelStreams.find((x) => x.name === stream.name) ?? nextLevelStreams[0];
  return {
    year, nextYear, stream, target,
    decisions: results.map((r) => promotionDecision({ studentId: r.student.id, name: r.name }, r.scores, settings, stream.isFinal || !target)),
  };
}
