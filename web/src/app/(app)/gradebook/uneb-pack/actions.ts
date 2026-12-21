"use server";
import { revalidatePath } from "next/cache";
import { and, eq, isNull } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { Forbidden, requirePerm, type Ctx } from "@/lib/auth";
import { UserError } from "@/lib/errors";
import { streamsOf } from "@/lib/queries";
import { gradableScope } from "@/lib/scope";
import { openSubmission, unebPack, upperStreams } from "@/lib/uneb";
import { unebSettings } from "@/lib/uneb-pack";
import { unebSettingsFormSchema, unebSubmitSchema, unebUnlockSchema } from "@/lib/validation";
import type { FormState } from "@/components/action-form";

const done = () => revalidatePath("/gradebook/uneb-pack");

/** The UNEB pack is run by a school-wide admin (Institution Admin or system staff); HODs can look. */
async function packAdmin(): Promise<Ctx> {
  const ctx = await requirePerm("grades.publish");
  if (ctx.readOnly) throw new Forbidden(ctx.readOnly);
  if ((await gradableScope(ctx)) !== null) throw new Forbidden("Only a school admin can change the UNEB pack.");
  return ctx;
}

export async function saveUnebSettings(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await packAdmin();
    const v = unebSettingsFormSchema.parse(Object.fromEntries(fd));
    const school = await db.query.schools.findFirst({ where: eq(s.schools.id, ctx.school.id) });
    if (!school) throw new UserError("School not found.");
    await db.update(s.schools).set({ settings: { ...school.settings, uneb: v } }).where(eq(s.schools.id, ctx.school.id));
    await audit(ctx, "uneb.settings", "school", ctx.school.id, { before: unebSettings(school.settings.uneb), after: v });
    done();
    return `Saved: S3 counts term ${v.termsS3.join(", ")}, S4 counts term ${v.termsS4.join(", ")}, ${v.deadlines.length} deadline${v.deadlines.length === 1 ? "" : "s"}.`;
  });
}

/** Mark a class's continuous assessment as sent to UNEB: the counted terms' scores and the UNEB projects lock. */
export async function markSubmitted(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await packAdmin();
    const v = unebSubmitSchema.parse(Object.fromEntries(fd));
    const year = await db.query.academicYears.findFirst({ where: and(eq(s.academicYears.id, v.yearId), eq(s.academicYears.schoolId, ctx.school.id)) });
    const stream = (await upperStreams(ctx.school.id, await streamsOf(ctx.school.id))).find((x) => x.id === v.streamId);
    if (!year || !stream) throw new UserError("Choose an S3 or S4 class on the Lower Secondary Curriculum and a year.");
    if (await openSubmission(stream.id, year.id)) throw new UserError("This class is already marked as sent to UNEB.");
    const pack = await unebPack(ctx.school.id, stream, year.id, ctx.school.settings.uneb);
    const incomplete = pack.rows.filter((r) => r.problems.length).length;
    const [row] = await db.insert(s.unebSubmissions).values({ schoolId: ctx.school.id, yearId: year.id, streamId: stream.id, terms: pack.terms, submittedBy: ctx.user.id }).returning({ id: s.unebSubmissions.id });
    await audit(ctx, "uneb.submit", "stream", stream.id, { year: year.name, terms: pack.terms, candidates: pack.rows.length, incomplete, submissionId: row.id });
    done();
    return `Marked as sent to UNEB. Term ${pack.terms.join(" and ")} scores and the UNEB projects of this class are now locked${incomplete ? `; ${incomplete} candidate${incomplete === 1 ? " was" : "s were"} still incomplete` : ""}.`;
  });
}

export async function unlockSubmission(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await packAdmin();
    const v = unebUnlockSchema.parse(Object.fromEntries(fd));
    const sub = await db.query.unebSubmissions.findFirst({ where: and(eq(s.unebSubmissions.id, v.id), eq(s.unebSubmissions.schoolId, ctx.school.id), isNull(s.unebSubmissions.unlockedAt)) });
    if (!sub) throw new UserError("Nothing locked to unlock.");
    await db.update(s.unebSubmissions).set({ unlockedAt: new Date(), unlockedBy: ctx.user.id, unlockReason: v.reason }).where(eq(s.unebSubmissions.id, sub.id));
    await audit(ctx, "uneb.unlock", "stream", sub.streamId, { submissionId: sub.id, reason: v.reason });
    done();
    return "Unlocked. Scores and projects for this class can be corrected; mark it as sent again when UNEB has the new scores.";
  });
}
