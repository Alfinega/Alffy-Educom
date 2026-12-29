"use server";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePerm } from "@/lib/auth";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { mayKeepHealth } from "@/lib/consent-rules";
import { UserError } from "@/lib/errors";
import type { FormState } from "@/components/action-form";
import { profileChangeFormSchema } from "@/lib/validation";
import { nest } from "@/lib/form";
import { hasChanges, proposedChanges } from "@/lib/parent-requests";
import { myChildren } from "@/lib/parent-links";
import { openHealth, sealHealth } from "@/lib/pii";
import { notifyMany, schoolPeople } from "@/lib/notify-events";

/** A parent asks the school to correct their own contact details or their child's (C-EDU-038). Nothing changes until the school approves. */
export async function requestProfileChange(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("portal");
    const v = profileChangeFormSchema.parse(nest(fd));
    const link = (await myChildren(ctx.school.id, ctx.user.id)).find((k) => k.st.id === v.studentId);
    if (!link) throw new UserError("This child isn't linked to your account.");
    const pending = await db.query.profileChangeRequests.findFirst({ where: and(eq(s.profileChangeRequests.studentId, v.studentId), eq(s.profileChangeRequests.guardianId, link.g.id), eq(s.profileChangeRequests.status, "pending")) });
    if (pending) throw new UserError("You already have a change waiting for the school. You can send another once they answer.");
    const changes = proposedChanges(v, { guardian: link.g, studentPhone: link.st.phone, health: openHealth(link.st.health) });
    if (!hasChanges(changes)) throw new UserError("Nothing is different from what the school has. Fill in only what should change.");
    if (changes.health && !mayKeepHealth(link.st.consents)) throw new UserError("You said no to health details for this child. Change that answer under Consents first.");
    if (changes.health) changes.health = sealHealth(changes.health);
    const [r] = await db.insert(s.profileChangeRequests).values({
      schoolId: ctx.school.id, studentId: link.st.id, guardianId: link.g.id, changes, note: v.note ?? null, requestedBy: ctx.user.id, requestedByName: ctx.user.name,
    }).returning();
    await audit(ctx, "profile_change.request", "student", link.st.id, { request: r.id, fields: [...Object.keys(changes.guardian ?? {}).map((k) => `guardian.${k}`), ...Object.keys(changes.student ?? {}).map((k) => `student.${k}`), ...(changes.health ? ["health"] : [])] });
    await notifyMany(await schoolPeople(ctx.school.id, ["institution_admin"]), {
      kind: "approval", title: `Details change request: ${link.st.firstName} ${link.st.lastName}`, body: `${ctx.user.name} asked to correct some details.`, href: "/students/changes",
    }, { except: ctx.user.id, skipIfUnreadSameHref: true });
    revalidatePath("/portal/changes");
    return "Sent to the school. You'll get a notice when they answer.";
  });
}
