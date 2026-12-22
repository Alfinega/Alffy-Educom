"use server";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePerm } from "@/lib/auth";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { UserError } from "@/lib/errors";
import type { FormState } from "@/components/action-form";
import { formId, readField } from "@/lib/form";
import { permissionSlipFormSchema } from "@/lib/validation";
import { activeYear, streamsOf, todayUG, visibleStreamIds } from "@/lib/queries";
import { slipLearners } from "@/lib/slips";
import { parentUsersOf } from "@/lib/parent-links";
import { notifyMany } from "@/lib/notify-events";

/** Staff send a permission slip to the parents of one class or the whole school (C-EDU-038). */
export async function createSlip(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("announce.send");
    const v = permissionSlipFormSchema.parse(Object.fromEntries(fd));
    if (v.dueOn < todayUG()) throw new UserError("The last day to answer can't be in the past.");
    const year = await activeYear(ctx.school.id);
    if (!year) throw new UserError("Set an active academic year in Settings first.");
    const visible = await visibleStreamIds(ctx);
    if (v.streamId) {
      const ok = (await streamsOf(ctx.school.id)).some((x) => x.id === v.streamId) && (!visible || visible.includes(v.streamId));
      if (!ok) throw new UserError("Choose one of your classes.");
    } else if (visible) throw new UserError("Only school admins can send a slip to the whole school. Choose a class.");
    if (v.eventId) {
      const ev = await db.query.schoolEvents.findFirst({ where: and(eq(s.schoolEvents.id, v.eventId), eq(s.schoolEvents.schoolId, ctx.school.id)) });
      if (!ev) throw new UserError("That event wasn't found.");
    }
    const [slip] = await db.insert(s.permissionSlips).values({ schoolId: ctx.school.id, title: v.title, details: v.details, streamId: v.streamId, yearId: year.id, eventId: v.eventId, cost: v.cost ?? null, dueOn: v.dueOn, createdBy: ctx.user.id }).returning();
    const learners = await slipLearners(slip);
    await notifyMany(await parentUsersOf(learners.map((l) => l.id)), { kind: "school", title: `Permission slip: ${v.title}`, body: `Please answer by ${v.dueOn}.`, href: "/portal/slips" }, { except: ctx.user.id });
    await audit(ctx, "slip.create", "permission_slip", slip.id, { title: v.title, stream: v.streamId, learners: learners.length, dueOn: v.dueOn });
    revalidatePath("/events/slips");
    return `Sent to the parents of ${learners.length} learner${learners.length === 1 ? "" : "s"}.`;
  });
}

/** Stops a slip taking answers before its due day. */
export async function closeSlip(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("announce.send");
    const id = readField(fd, "id", formId);
    const [done] = await db.update(s.permissionSlips).set({ closedAt: new Date() }).where(and(eq(s.permissionSlips.id, id), eq(s.permissionSlips.schoolId, ctx.school.id))).returning();
    if (!done) throw new UserError("That slip wasn't found.");
    await audit(ctx, "slip.close", "permission_slip", id, {});
    revalidatePath(`/events/slips/${id}`);
    return "Closed. Parents can no longer answer.";
  });
}
