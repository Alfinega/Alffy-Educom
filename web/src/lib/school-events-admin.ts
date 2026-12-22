import "server-only";
import { and, eq } from "drizzle-orm";
import type { z } from "zod";
import { db, schema as s } from "@/db";
import { Forbidden, type Ctx } from "./auth";
import { audit } from "./audit";
import { moderate } from "./moderation";
import { UserError } from "./errors";
import { campusForRecord } from "./campuses";
import { campusLimit, inCampus } from "./campus-rules";
import { eventVisible, fromKampala, kampalaTime } from "./events";
import { eventScope, notifyEvent } from "./school-events";
import type { eventSchema } from "./validation";

type EventInput = z.infer<typeof eventSchema>;

/** Adds an event to the school calendar and tells its audience in the app. Shared by the screen and the API. */
export async function addSchoolEvent(ctx: Ctx, v: EventInput, campus: string | null) {
  if (!ctx.perms.has("announce.send")) throw new Forbidden("You can't add events.");
  if (ctx.readOnly) throw new Forbidden(ctx.readOnly);
  const title = await moderate(ctx, "event", v.title);
  const details = v.details ? await moderate(ctx, "event", v.details) : "";
  if (v.streamId) {
    const ok = await db.query.streams.findFirst({ where: and(eq(s.streams.id, v.streamId), eq(s.streams.schoolId, ctx.school.id)) });
    if (!ok) throw new UserError("Choose a class from this school");
  }
  const campusId = await campusForRecord(ctx, campus);
  const [ev] = await db.insert(s.schoolEvents).values({
    schoolId: ctx.school.id, campusId, title, details, location: v.location ?? "",
    startsAt: fromKampala(v.day, v.startTime || "00:00"), endsAt: v.endTime ? fromKampala(v.day, v.endTime) : null, allDay: !v.startTime,
    audience: v.audience, streamId: v.audience === "stream" ? v.streamId || null : null,
    repeat: v.repeat, repeatUntil: v.repeat === "none" ? null : v.repeatUntil || null, askRsvp: v.askRsvp, createdBy: ctx.user.id,
  }).returning();
  await audit(ctx, "event.add", "school_event", ev.id, { audience: ev.audience, repeat: ev.repeat, campusId });
  const when = new Date(ev.startsAt).toLocaleDateString("en-GB", { timeZone: "Africa/Kampala", weekday: "short", day: "numeric", month: "short" });
  await notifyEvent(ev, `New event: ${ev.title}`, `${when}${ev.allDay ? "" : ` at ${kampalaTime(ev.startsAt)}`}${ev.location ? ` · ${ev.location}` : ""}`, ctx.user.id);
  return ev;
}

/** Cancels an event (kept on record, shown as cancelled) and tells its audience. */
export async function cancelSchoolEvent(ctx: Ctx, id: string) {
  if (!ctx.perms.has("announce.send")) throw new Forbidden("You can't cancel events.");
  if (ctx.readOnly) throw new Forbidden(ctx.readOnly);
  const ev = await db.query.schoolEvents.findFirst({ where: and(eq(s.schoolEvents.id, id), eq(s.schoolEvents.schoolId, ctx.school.id)) });
  if (!ev || !inCampus(ev.campusId, campusLimit(ctx.memberships, ctx.user.systemRole))) throw new UserError("That event wasn't found.");
  if (ev.cancelledAt) return ev;
  const [done] = await db.update(s.schoolEvents).set({ cancelledAt: new Date() }).where(eq(s.schoolEvents.id, ev.id)).returning();
  await audit(ctx, "event.cancel", "school_event", ev.id, {});
  await notifyEvent(ev, `Cancelled: ${ev.title}`, "This event has been cancelled.", ctx.user.id);
  return done;
}

/** Records whether the person will come. */
export async function rsvpSchoolEvent(ctx: Ctx, id: string, response: "yes" | "maybe" | "no") {
  if (ctx.readOnly) throw new Forbidden(ctx.readOnly);
  const ev = await db.query.schoolEvents.findFirst({ where: and(eq(s.schoolEvents.id, id), eq(s.schoolEvents.schoolId, ctx.school.id)) });
  if (!ev || !eventVisible(ev, await eventScope(ctx))) throw new UserError("That event wasn't found.");
  if (ev.cancelledAt) throw new UserError("That event was cancelled.");
  if (!ev.askRsvp) throw new UserError("That event doesn't ask who is coming.");
  await db.insert(s.eventRsvps).values({ eventId: ev.id, userId: ctx.user.id, response })
    .onConflictDoUpdate({ target: [s.eventRsvps.eventId, s.eventRsvps.userId], set: { response, updatedAt: new Date() } });
}
