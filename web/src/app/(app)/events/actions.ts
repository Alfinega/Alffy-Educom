"use server";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePerm } from "@/lib/auth";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { eventSchema } from "@/lib/validation";
import { moderate } from "@/lib/moderation";
import { UserError } from "@/lib/errors";
import { campusForRecord } from "@/lib/campuses";
import { campusLimit, inCampus } from "@/lib/campus-rules";
import { eventVisible, fromKampala, kampalaTime } from "@/lib/events";
import { eventScope, notifyEvent } from "@/lib/school-events";
import type { FormState } from "@/components/action-form";
import { formId, optionalId, readField, tryReadForm } from "@/lib/form";
import { z } from "zod";

/** Adds an event to the school calendar and tells its audience in the app. */
export async function addEvent(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("announce.send");
    const v = eventSchema.parse(Object.fromEntries(fd));
    v.title = await moderate(ctx, "event", v.title);
    if (v.details) v.details = await moderate(ctx, "event", v.details);
    if (v.streamId) {
      const ok = await db.query.streams.findFirst({ where: and(eq(s.streams.id, v.streamId), eq(s.streams.schoolId, ctx.school.id)) });
      if (!ok) throw new UserError("Choose a class from this school");
    }
    const campusId = await campusForRecord(ctx, readField(fd, "campusId", optionalId) ?? null);
    const [ev] = await db.insert(s.schoolEvents).values({
      schoolId: ctx.school.id, campusId, title: v.title, details: v.details ?? "", location: v.location ?? "",
      startsAt: fromKampala(v.day, v.startTime || "00:00"), endsAt: v.endTime ? fromKampala(v.day, v.endTime) : null, allDay: !v.startTime,
      audience: v.audience, streamId: v.audience === "stream" ? v.streamId || null : null,
      repeat: v.repeat, repeatUntil: v.repeat === "none" ? null : v.repeatUntil || null, askRsvp: v.askRsvp, createdBy: ctx.user.id,
    }).returning();
    await audit(ctx, "event.add", "school_event", ev.id, { audience: ev.audience, repeat: ev.repeat, campusId });
    const when = new Date(ev.startsAt).toLocaleDateString("en-GB", { timeZone: "Africa/Kampala", weekday: "short", day: "numeric", month: "short" });
    await notifyEvent(ev, `New event: ${ev.title}`, `${when}${ev.allDay ? "" : ` at ${kampalaTime(ev.startsAt)}`}${ev.location ? ` · ${ev.location}` : ""}`, ctx.user.id);
    revalidatePath("/events");
    return "Event added to the calendar.";
  });
}

/** Cancels an event (kept on record, shown as cancelled) and tells its audience. */
export async function cancelEvent(fd: FormData) {
  const ctx = await requirePerm("announce.send");
  const f = tryReadForm(fd, { id: formId });
  if (!f) return;
  const ev = await db.query.schoolEvents.findFirst({ where: and(eq(s.schoolEvents.id, f.id), eq(s.schoolEvents.schoolId, ctx.school.id)) });
  if (!ev || ev.cancelledAt || !inCampus(ev.campusId, campusLimit(ctx.memberships, ctx.user.systemRole))) return;
  await db.update(s.schoolEvents).set({ cancelledAt: new Date() }).where(eq(s.schoolEvents.id, ev.id));
  await audit(ctx, "event.cancel", "school_event", ev.id, {});
  await notifyEvent(ev, `Cancelled: ${ev.title}`, "This event has been cancelled.", ctx.user.id);
  revalidatePath("/events");
}

/** Records whether the person will come. */
export async function rsvpEvent(fd: FormData) {
  const ctx = await requirePerm("announce.view", "announce.send");
  const f = tryReadForm(fd, { id: formId, response: z.enum(["yes", "maybe", "no"]) });
  if (!f) return;
  const { response } = f;
  const ev = await db.query.schoolEvents.findFirst({ where: and(eq(s.schoolEvents.id, f.id), eq(s.schoolEvents.schoolId, ctx.school.id)) });
  if (!ev || ev.cancelledAt || !ev.askRsvp || !eventVisible(ev, await eventScope(ctx))) return;
  await db.insert(s.eventRsvps).values({ eventId: ev.id, userId: ctx.user.id, response })
    .onConflictDoUpdate({ target: [s.eventRsvps.eventId, s.eventRsvps.userId], set: { response, updatedAt: new Date() } });
  revalidatePath("/events");
}
