"use server";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePerm } from "@/lib/auth";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { HEALTH_NO, mayKeepHealth } from "@/lib/consent-rules";
import { UserError } from "@/lib/errors";
import type { FormState } from "@/components/action-form";
import { decideChangeSchema } from "@/lib/validation";
import { openHealth, sealHealth } from "@/lib/pii";
import { notifyMany } from "@/lib/notify-events";

/** The office approves (applies) or turns down a parent's change request (C-EDU-038). */
export async function decideProfileChange(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("students.manage");
    const v = decideChangeSchema.parse(Object.fromEntries(fd));
    const r = await db.query.profileChangeRequests.findFirst({ where: and(eq(s.profileChangeRequests.id, v.id), eq(s.profileChangeRequests.schoolId, ctx.school.id)) });
    if (!r) throw new UserError("That request wasn't found.");
    if (r.status !== "pending") throw new UserError("Someone has already answered this request.");
    if (v.decision === "rejected" && !v.reason) throw new UserError("Say why, so the parent knows what to do.");
    await db.transaction(async (tx) => {
      const [done] = await tx.update(s.profileChangeRequests).set({ status: v.decision, decidedBy: ctx.user.id, decidedAt: new Date(), reason: v.reason ?? null })
        .where(and(eq(s.profileChangeRequests.id, r.id), eq(s.profileChangeRequests.status, "pending"))).returning();
      if (!done) throw new UserError("Someone has already answered this request.");
      if (v.decision !== "approved") return;
      const c = r.changes;
      if (c.guardian && Object.keys(c.guardian).length) await tx.update(s.guardians).set(c.guardian).where(and(eq(s.guardians.id, r.guardianId), eq(s.guardians.schoolId, ctx.school.id)));
      const st = await tx.query.students.findFirst({ where: and(eq(s.students.id, r.studentId), eq(s.students.schoolId, ctx.school.id)) });
      if (!st) throw new UserError("That learner wasn't found.");
      if (c.health && Object.keys(c.health).length && !mayKeepHealth(st.consents)) throw new UserError(HEALTH_NO);
      const set: Partial<typeof s.students.$inferInsert> = {};
      if (c.student?.phone) set.phone = c.student.phone;
      if (c.health && Object.keys(c.health).length) set.health = sealHealth({ ...openHealth(st.health), ...openHealth(c.health) });
      if (Object.keys(set).length) await tx.update(s.students).set(set).where(eq(s.students.id, st.id));
    });
    await audit(ctx, `profile_change.${v.decision === "approved" ? "approve" : "reject"}`, "student", r.studentId, { request: r.id, reason: v.reason ?? null });
    await notifyMany([r.requestedBy], {
      kind: "school", title: v.decision === "approved" ? "Your details were updated" : "Your change wasn't made",
      body: v.decision === "approved" ? "The school checked and made the changes you asked for." : `The school said: ${v.reason}`, href: "/portal/changes",
    });
    revalidatePath("/students/changes");
    return v.decision === "approved" ? "Changed." : "Turned down; the parent has been told why.";
  });
}
