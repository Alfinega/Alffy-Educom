import "server-only";
import { and, eq, inArray, isNull, or } from "drizzle-orm";
import { db, schema as s } from "@/db";
import type { Ctx } from "./auth";
import { activeYear } from "./queries";
import { campusLimit } from "./campus-rules";
import { familyOf, notifyMany } from "./notify-events";
import { type EventScope } from "./events";

/** The scope of events a person sees (C-EDU-014). Staff and managers: every event within their campuses. Parents and students: their groups and their children's (or own) classes. */
export async function eventScope(ctx: Ctx): Promise<EventScope> {
  if (ctx.perms.has("announce.send") || ctx.roles.has("staff") || ctx.roles.has("hod") || ctx.roles.has("institution_admin") || ctx.user.systemRole) {
    return { kind: "staff", campuses: campusLimit(ctx.memberships, ctx.user.systemRole) };
  }
  const year = await activeYear(ctx.school.id);
  const kids = await db.selectDistinct({ id: s.students.id }).from(s.students)
    .leftJoin(s.studentGuardians, eq(s.studentGuardians.studentId, s.students.id))
    .leftJoin(s.guardians, eq(s.guardians.id, s.studentGuardians.guardianId))
    .where(and(eq(s.students.schoolId, ctx.school.id), or(eq(s.guardians.userId, ctx.user.id), eq(s.students.userId, ctx.user.id))));
  const rows = year && kids.length ? await db.select({ id: s.enrolments.streamId, campusId: s.streams.campusId }).from(s.enrolments)
    .innerJoin(s.streams, eq(s.streams.id, s.enrolments.streamId))
    .where(and(eq(s.enrolments.yearId, year.id), inArray(s.enrolments.studentId, kids.map((k) => k.id)))) : [];
  const groups = ["all", ...(ctx.roles.has("parent") ? ["parents"] : []), ...(ctx.roles.has("student") ? ["students"] : [])];
  return { kind: "family", groups, streamIds: rows.map((r) => r.id), campuses: [...new Set(rows.map((r) => r.campusId).filter(Boolean) as string[])] };
}

type Ev = { id: string; schoolId: string; title: string; audience: string; streamId: string | null; campusId: string | null };

/** The accounts an event is for: its audience, narrowed to its campus when it has one. */
export async function eventPeople(ev: Ev): Promise<string[]> {
  const ids: string[] = [];
  const wantStaff = ev.audience === "all" || ev.audience === "staff";
  const wantFamilies = ev.audience !== "staff";
  if (wantStaff) {
    const staff = await db.select({ u: s.memberships.userId }).from(s.memberships)
      .where(and(eq(s.memberships.schoolId, ev.schoolId), inArray(s.memberships.role, ["institution_admin", "hod", "staff"]),
        ev.campusId ? or(isNull(s.memberships.campusId), eq(s.memberships.campusId, ev.campusId)) : undefined));
    ids.push(...staff.map((r) => r.u));
  }
  if (wantFamilies) {
    const year = await activeYear(ev.schoolId);
    if (year) {
      const kids = await db.select({ id: s.enrolments.studentId }).from(s.enrolments).innerJoin(s.streams, eq(s.streams.id, s.enrolments.streamId))
        .where(and(eq(s.enrolments.schoolId, ev.schoolId), eq(s.enrolments.yearId, year.id), eq(s.enrolments.status, "active"),
          ev.audience === "stream" && ev.streamId ? eq(s.enrolments.streamId, ev.streamId) : undefined,
          ev.campusId ? or(isNull(s.streams.campusId), eq(s.streams.campusId, ev.campusId)) : undefined));
      const kidIds = kids.map((k) => k.id);
      if (ev.audience === "students") {
        if (kidIds.length) ids.push(...(await db.select({ u: s.students.userId }).from(s.students).where(inArray(s.students.id, kidIds))).map((r) => r.u).filter(Boolean) as string[]);
      } else if (ev.audience === "parents") {
        const fam = await familyOf(kidIds);
        const own = kidIds.length ? new Set((await db.select({ u: s.students.userId }).from(s.students).where(inArray(s.students.id, kidIds))).map((r) => r.u)) : new Set();
        ids.push(...fam.filter((u) => !own.has(u)));
      } else ids.push(...(await familyOf(kidIds)));
    }
  }
  return [...new Set(ids)];
}

/** Tells the event's audience in the app (no SMS or email). */
export async function notifyEvent(ev: Ev, title: string, body: string, except?: string | null) {
  await notifyMany(await eventPeople(ev), { kind: "school", topic: "events", title, body: body.slice(0, 160), href: "/events" }, { except });
}
