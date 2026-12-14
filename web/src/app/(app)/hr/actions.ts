"use server";
import { revalidatePath } from "next/cache";
import { and, eq, gte, inArray, lte, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { requirePerm, Forbidden } from "@/lib/auth";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { leaveSchema, staffProfileSchema } from "@/lib/validation";
import { workingDays } from "@/lib/payroll";
import { todayUG } from "@/lib/queries";
import { UserError } from "@/lib/errors";
import type { FormState } from "@/components/action-form";
import { onLeaveDecided } from "@/lib/notify-events";

export async function saveProfile(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("hr.manage");
    const v = staffProfileSchema.parse(Object.fromEntries(fd));
    const m = await db.query.memberships.findFirst({ where: and(eq(s.memberships.id, v.membershipId), eq(s.memberships.schoolId, ctx.school.id)) });
    if (!m || !["institution_admin", "hod", "staff"].includes(m.role)) throw new UserError("Choose a staff member of this school");
    const clash = await db.query.staffProfiles.findFirst({ where: and(eq(s.staffProfiles.schoolId, ctx.school.id), eq(s.staffProfiles.staffNo, v.staffNo), ne(s.staffProfiles.membershipId, v.membershipId)) });
    if (clash) throw new UserError("That staff number is already used");
    const row = { ...v, schoolId: ctx.school.id, endDate: v.endDate || null };
    await db.insert(s.staffProfiles).values(row).onConflictDoUpdate({ target: s.staffProfiles.membershipId, set: row });
    await audit(ctx, "hr.profile", "membership", v.membershipId, { staffNo: v.staffNo }); // salary figures stay out of the audit text
    revalidatePath("/hr");
    return "Staff record saved.";
  });
}

export async function markStaff(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("hr.manage");
    const date = z.iso.date().parse(fd.get("date"));
    if (date > todayUG()) throw new UserError("You can't mark a future date.");
    const marks = [...fd.entries()].filter(([k]) => k.startsWith("m.")).map(([k, v]) => ({ id: k.slice(2), status: z.enum(["present", "late", "absent", "excused"]).parse(v) }));
    const mine = new Set((await db.select({ id: s.memberships.id }).from(s.memberships).where(eq(s.memberships.schoolId, ctx.school.id))).map((r) => r.id));
    for (const x of marks.filter((x) => mine.has(x.id))) {
      await db.insert(s.staffAttendance).values({ schoolId: ctx.school.id, membershipId: x.id, date, status: x.status, markedBy: ctx.user.id })
        .onConflictDoUpdate({ target: [s.staffAttendance.membershipId, s.staffAttendance.date], set: { status: x.status, markedBy: ctx.user.id } });
    }
    await audit(ctx, "hr.attendance", "school", ctx.school.id, { date, count: marks.length });
    revalidatePath("/hr");
    return `Staff attendance saved for ${marks.length}.`;
  });
}

/** Annual leave days already approved or pending this calendar year. */
async function annualUsed(membershipId: string, year: string) {
  const r = await db.select({ d: sql<number>`coalesce(sum(${s.leaveRequests.days}), 0)::int` }).from(s.leaveRequests).where(and(
    eq(s.leaveRequests.membershipId, membershipId), eq(s.leaveRequests.type, "annual"), inArray(s.leaveRequests.status, ["pending", "hod_approved", "approved"]),
    gte(s.leaveRequests.startsOn, `${year}-01-01`), lte(s.leaveRequests.startsOn, `${year}-12-31`)));
  return r[0].d;
}

export async function requestLeave(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("hr.self");
    const v = leaveSchema.parse(Object.fromEntries(fd));
    const me = ctx.memberships.find((m) => m.role !== "parent" && m.role !== "student");
    if (!me) throw new Forbidden();
    const days = workingDays(v.startsOn, v.endsOn);
    if (!days) throw new UserError("Those dates have no working days.");
    const overlap = await db.query.leaveRequests.findFirst({ where: and(eq(s.leaveRequests.membershipId, me.id), inArray(s.leaveRequests.status, ["pending", "hod_approved", "approved"]), lte(s.leaveRequests.startsOn, v.endsOn), gte(s.leaveRequests.endsOn, v.startsOn)) });
    if (overlap) throw new UserError("You already have leave booked over those dates.");
    if (v.type === "annual") {
      const prof = await db.query.staffProfiles.findFirst({ where: eq(s.staffProfiles.membershipId, me.id) });
      const allowed = prof?.annualLeaveDays ?? 21;
      const used = await annualUsed(me.id, v.startsOn.slice(0, 4));
      if (used + days > allowed) throw new UserError(`That is ${days} days; you have ${allowed - used} annual leave days left this year.`);
    }
    // HODs and admins skip the HOD step (decision: HOD then Institution Admin).
    const status = me.role === "staff" ? "pending" : "hod_approved";
    const [r] = await db.insert(s.leaveRequests).values({ schoolId: ctx.school.id, membershipId: me.id, type: v.type, startsOn: v.startsOn, endsOn: v.endsOn, days, reason: v.reason, status }).returning();
    await audit(ctx, "leave.request", "leave", r.id, { type: v.type, days });
    revalidatePath("/hr");
    return `Leave request sent (${days} working days).`;
  });
}

export async function decideLeave(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("leave.approve");
    const { id, decision, note } = z.object({ id: z.uuid(), decision: z.enum(["approve", "reject"]), note: z.string().optional() }).parse(Object.fromEntries(fd));
    const row = await db.select({ r: s.leaveRequests, m: s.memberships }).from(s.leaveRequests).innerJoin(s.memberships, eq(s.memberships.id, s.leaveRequests.membershipId))
      .where(and(eq(s.leaveRequests.id, id), eq(s.leaveRequests.schoolId, ctx.school.id))).then((x) => x[0]);
    if (!row) throw new UserError("Request not found");
    if (row.m.userId === ctx.user.id) throw new Forbidden("You can't decide your own leave.");
    const isAdmin = ctx.roles.has("institution_admin") || ctx.user.systemRole === "system_admin" || ctx.user.systemRole === "system_master";
    const hodDepts = ctx.memberships.filter((m) => m.role === "hod").map((m) => m.department);
    let next: "hod_approved" | "approved" | "rejected";
    if (row.r.status === "pending" && (isAdmin || hodDepts.includes(row.m.department))) next = decision === "reject" ? "rejected" : isAdmin ? "approved" : "hod_approved";
    else if (row.r.status === "hod_approved" && isAdmin) next = decision === "reject" ? "rejected" : "approved";
    else throw new Forbidden(row.r.status === "hod_approved" ? "This request now needs the Institution Admin." : "Only the staff member's HOD or the Institution Admin can decide this.");
    await db.update(s.leaveRequests).set({ status: next, note: note || row.r.note, ...(next === "hod_approved" ? { hodBy: ctx.user.id } : { adminBy: ctx.user.id }) }).where(eq(s.leaveRequests.id, id));
    await audit(ctx, `leave.${next}`, "leave", id);
    await onLeaveDecided(id);
    revalidatePath("/hr");
    return next === "rejected" ? "Request rejected." : next === "approved" ? "Leave approved." : "Approved by HOD. It now goes to the Institution Admin.";
  });
}

