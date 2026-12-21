"use server";
import { ownCampusId } from "@/lib/campuses";
import { revalidatePath } from "next/cache";
import { and, count, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { requirePerm } from "@/lib/auth";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { routeAssignSchema, routeSchema, vehicleSchema } from "@/lib/validation";
import { UserError } from "@/lib/errors";
import type { FormState } from "@/components/action-form";
import { many, optionalId, readField } from "@/lib/form";

export async function addVehicle(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("transport.manage");
    const v = vehicleSchema.parse(Object.fromEntries(fd));
    const [x] = await db.insert(s.vehicles).values({ ...v, schoolId: ctx.school.id }).onConflictDoNothing().returning();
    if (!x) throw new UserError("A vehicle with that registration already exists");
    await audit(ctx, "transport.vehicle", "vehicle", x.id, { regNo: v.regNo });
    revalidatePath("/transport");
    return `Vehicle ${v.regNo} added.`;
  });
}

export async function addRoute(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("transport.manage");
    const v = routeSchema.parse(Object.fromEntries(fd));
    if (v.vehicleId && !(await db.query.vehicles.findFirst({ where: and(eq(s.vehicles.id, v.vehicleId), eq(s.vehicles.schoolId, ctx.school.id)) }))) throw new UserError("Choose a vehicle from this school");
    const [r] = await db.insert(s.routes).values({ schoolId: ctx.school.id, name: v.name, vehicleId: v.vehicleId || null, campusId: await ownCampusId(ctx.school.id, readField(fd, "campusId", optionalId) ?? null), stops: v.stops, termFee: v.termFee }).returning();
    await audit(ctx, "transport.route", "route", r.id, { name: v.name });
    revalidatePath("/transport");
    return `Route ${v.name} added.`;
  });
}

export async function assignStudent(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("transport.manage");
    const v = routeAssignSchema.parse(Object.fromEntries(fd));
    const route = await db.query.routes.findFirst({ where: and(eq(s.routes.id, v.routeId), eq(s.routes.schoolId, ctx.school.id)) });
    const st = await db.query.students.findFirst({ where: and(eq(s.students.id, v.studentId), eq(s.students.schoolId, ctx.school.id)) });
    if (!route || !st) throw new UserError("Choose a route and student from this school");
    if (!route.stops.includes(v.stop)) throw new UserError(`${v.stop} is not a stop on ${route.name}`);
    if (route.vehicleId) {
      const veh = (await db.query.vehicles.findFirst({ where: eq(s.vehicles.id, route.vehicleId) }))!;
      const [{ n }] = await db.select({ n: count() }).from(s.routeAssignments).where(eq(s.routeAssignments.routeId, route.id));
      if (n >= veh.capacity) throw new UserError(`${veh.regNo} is full (${veh.capacity} seats).`);
    }
    await db.insert(s.routeAssignments).values(v).onConflictDoUpdate({ target: s.routeAssignments.studentId, set: { routeId: v.routeId, stop: v.stop } });
    await db.update(s.students).set({ logistics: { ...st.logistics, transport: "school_bus" } }).where(eq(s.students.id, st.id));
    await audit(ctx, "transport.assign", "student", st.id, { route: route.name });
    revalidatePath("/transport");
    return `${st.firstName} assigned to ${route.name} (${v.stop}). The route fee is added to the next invoice.`;
  });
}

export async function logRide(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("transport.manage");
    const { routeId, event } = z.object({ routeId: z.uuid(), event: z.enum(["boarded_am", "dropped_am", "boarded_pm", "dropped_pm"]) }).parse(Object.fromEntries(fd));
    const ids = readField(fd, "studentId", many(z.uuid("Tick students from the list"), 2000));
    const riders = new Set((await db.select({ id: s.routeAssignments.studentId }).from(s.routeAssignments).where(eq(s.routeAssignments.routeId, routeId))).map((r) => r.id));
    const valid = ids.filter((i) => riders.has(i));
    if (!valid.length) throw new UserError("Tick at least one student on this route");
    await db.insert(s.transportLogs).values(valid.map((studentId) => ({ schoolId: ctx.school.id, routeId, studentId, event, by: ctx.user.id })));
    await audit(ctx, "transport.log", "route", routeId, { event, count: valid.length });
    revalidatePath("/transport");
    return `Logged ${event.replace("_", " ")} for ${valid.length} students.`;
  });
}
