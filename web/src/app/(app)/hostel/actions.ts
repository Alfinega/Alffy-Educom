"use server";
import { ownCampusId } from "@/lib/campuses";
import { revalidatePath } from "next/cache";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { requirePerm } from "@/lib/auth";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { allocateSchema, hostelSchema, roomSchema } from "@/lib/validation";
import { UserError } from "@/lib/errors";
import type { FormState } from "@/components/action-form";
import { optionalId, readField } from "@/lib/form";

export async function addHostel(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("hostel.manage");
    const v = hostelSchema.parse(Object.fromEntries(fd));
    const [h] = await db.insert(s.hostels).values({ ...v, schoolId: ctx.school.id, campusId: await ownCampusId(ctx.school.id, readField(fd, "campusId", optionalId) ?? null) }).returning();
    await audit(ctx, "hostel.add", "hostel", h.id, { name: v.name });
    revalidatePath("/hostel");
    return `${v.name} added.`;
  });
}

export async function addRoom(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("hostel.manage");
    const v = roomSchema.parse(Object.fromEntries(fd));
    const h = await db.query.hostels.findFirst({ where: and(eq(s.hostels.id, v.hostelId), eq(s.hostels.schoolId, ctx.school.id)) });
    if (!h) throw new UserError("Hostel not found");
    await db.insert(s.rooms).values(v);
    revalidatePath("/hostel");
    return `Room ${v.name} added with ${v.beds} beds.`;
  });
}

/** Current occupants of a room (not checked out). */
const current = (roomId: string) => db.select().from(s.bedAllocations).where(and(eq(s.bedAllocations.roomId, roomId), isNull(s.bedAllocations.checkedOutAt)));

export async function allocate(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("hostel.manage");
    const v = allocateSchema.parse(Object.fromEntries(fd));
    const room = await db.select({ r: s.rooms, h: s.hostels }).from(s.rooms).innerJoin(s.hostels, eq(s.hostels.id, s.rooms.hostelId)).where(and(eq(s.rooms.id, v.roomId), eq(s.hostels.schoolId, ctx.school.id))).then((r) => r[0]);
    const st = await db.query.students.findFirst({ where: and(eq(s.students.id, v.studentId), eq(s.students.schoolId, ctx.school.id)) });
    if (!room || !st) throw new UserError("Choose a room and a student from this school");
    if (st.studentType !== "boarding") throw new UserError(`${st.firstName} is a day scholar. Change them to boarding first.`);
    if (room.h.gender !== "mixed" && room.h.gender !== st.gender) throw new UserError(`${room.h.name} is a ${room.h.gender} hostel.`);
    const already = await db.query.bedAllocations.findFirst({ where: and(eq(s.bedAllocations.studentId, st.id), isNull(s.bedAllocations.checkedOutAt)) });
    if (already) throw new UserError(`${st.firstName} already has a bed. Check them out first.`);
    const taken = new Set((await current(room.r.id)).map((a) => a.bed));
    const bed = Array.from({ length: room.r.beds }, (_, i) => i + 1).find((b) => !taken.has(b));
    if (!bed) throw new UserError(`Room ${room.r.name} is full.`);
    await db.insert(s.bedAllocations).values({ schoolId: ctx.school.id, roomId: room.r.id, bed, studentId: st.id });
    await audit(ctx, "hostel.allocate", "student", st.id, { room: room.r.name, bed });
    revalidatePath("/hostel");
    return `${st.firstName} allocated ${room.h.name} room ${room.r.name}, bed ${bed}.`;
  });
}

export async function checkInOut(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("hostel.manage");
    const { id, action } = z.object({ id: z.uuid(), action: z.enum(["in", "out"]) }).parse(Object.fromEntries(fd));
    const a = await db.query.bedAllocations.findFirst({ where: and(eq(s.bedAllocations.id, id), eq(s.bedAllocations.schoolId, ctx.school.id)) });
    if (!a || a.checkedOutAt) throw new UserError("Allocation not found");
    await db.update(s.bedAllocations).set(action === "in" ? { checkedInAt: new Date() } : { checkedOutAt: new Date() }).where(eq(s.bedAllocations.id, id));
    await audit(ctx, `hostel.check_${action}`, "student", a.studentId);
    revalidatePath("/hostel");
    return action === "in" ? "Checked in." : "Checked out. The bed is free.";
  });
}

export async function addIncident(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("hostel.manage");
    const v = z.object({ hostelId: z.uuid(), studentId: z.union([z.uuid(), z.literal("")]), note: z.string().trim().min(5, "Describe what happened") }).parse(Object.fromEntries(fd));
    const h = await db.query.hostels.findFirst({ where: and(eq(s.hostels.id, v.hostelId), eq(s.hostels.schoolId, ctx.school.id)) });
    if (!h) throw new UserError("Hostel not found");
    await db.insert(s.hostelIncidents).values({ schoolId: ctx.school.id, hostelId: v.hostelId, studentId: v.studentId || null, note: v.note, by: ctx.user.id });
    await audit(ctx, "hostel.incident", "hostel", v.hostelId);
    revalidatePath("/hostel");
    return "Incident recorded.";
  });
}
