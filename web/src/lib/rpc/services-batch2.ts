import "server-only";
import type { ConnectRouter } from "@connectrpc/connect";
import { timestampFromDate } from "@bufbuild/protobuf/wkt";
import { and, count, desc, eq, gte, inArray, isNull, lt, or, sql, type SQL } from "drizzle-orm";
import { HostelService, InventoryService, StaffService, TransportService } from "@educom/brain/api";
import { db, schema as s } from "@/db";
import { callOf, invalid, notFound, page, pageInfo, uuid } from "./auth";
import { runAction } from "./bridge";
import { fromKampala, addDays } from "../events";
import { todayUG } from "../queries";
import { campusLimit, inCampus } from "../campus-rules";
import { addHostel, addIncident, addRoom, allocate, checkInOut } from "@/app/(app)/hostel/actions";
import { addRoute, addVehicle, assignStudent, logRide } from "@/app/(app)/transport/actions";
import { addItem, addSupplier, moveStock } from "@/app/(app)/inventory/actions";
import { decideLeave, markStaff, requestLeave } from "@/app/(app)/hr/actions";

const ts = (d: Date | null | undefined) => (d ? timestampFromDate(d) : undefined);
const opt = <T>(v: T | null | undefined) => v ?? undefined;
const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`));
type HC = Parameters<typeof callOf>[0];
const need = (hc: HC, perm: Parameters<ReturnType<typeof callOf>["ctx"]["perms"]["has"]>[0], what: string) => {
  const { ctx } = callOf(hc);
  if (!ctx.perms.has(perm)) throw invalid(`${what} isn't open to this key's owner.`);
  return ctx;
};
/** The row that a screen just made, found as the one that wasn't there before (these tables keep no creation time). */
async function made<T extends { id: string }>(before: Set<string>, rows: T[]) {
  return rows.find((r) => !before.has(r.id));
}

async function hostelsOut(schoolId: string, only?: string) {
  const hs = await db.select().from(s.hostels).where(and(eq(s.hostels.schoolId, schoolId), only ? eq(s.hostels.id, only) : undefined)).orderBy(s.hostels.name);
  const rooms = hs.length ? await db.select().from(s.rooms).where(inArray(s.rooms.hostelId, hs.map((h) => h.id))).orderBy(s.rooms.name) : [];
  const allocs = rooms.length ? await db.select({ a: s.bedAllocations, f: s.students.firstName, l: s.students.lastName }).from(s.bedAllocations).innerJoin(s.students, eq(s.students.id, s.bedAllocations.studentId))
    .where(and(inArray(s.bedAllocations.roomId, rooms.map((r) => r.id)), isNull(s.bedAllocations.checkedOutAt))) : [];
  return hs.map((h) => ({
    id: h.id, name: h.name, gender: h.gender, wardenName: opt(h.wardenName), campusId: opt(h.campusId),
    rooms: rooms.filter((r) => r.hostelId === h.id).map((r) => ({
      id: r.id, name: r.name, beds: r.beds,
      allocations: allocs.filter((x) => x.a.roomId === r.id).sort((a, b) => a.a.bed - b.a.bed).map((x) => ({ id: x.a.id, bed: x.a.bed, studentId: x.a.studentId, studentName: `${x.f} ${x.l}`, checkedInAt: ts(x.a.checkedInAt) })),
    })),
  }));
}

async function routesOut(schoolId: string) {
  const rs = await db.select().from(s.routes).where(eq(s.routes.schoolId, schoolId)).orderBy(s.routes.name);
  const riders = rs.length ? await db.select({ a: s.routeAssignments, f: s.students.firstName, l: s.students.lastName }).from(s.routeAssignments).innerJoin(s.students, eq(s.students.id, s.routeAssignments.studentId))
    .where(inArray(s.routeAssignments.routeId, rs.map((r) => r.id))) : [];
  return rs.map((r) => ({
    id: r.id, name: r.name, vehicleId: opt(r.vehicleId), campusId: opt(r.campusId), stops: r.stops, termFee: BigInt(Math.round(Number(r.termFee))),
    riders: riders.filter((x) => x.a.routeId === r.id).map((x) => ({ studentId: x.a.studentId, studentName: `${x.f} ${x.l}`, stop: x.a.stop })),
  }));
}

async function itemsOut(schoolId: string, ids?: string[]) {
  const items = await db.select().from(s.inventoryItems).where(and(eq(s.inventoryItems.schoolId, schoolId), ids ? inArray(s.inventoryItems.id, ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]) : undefined)).orderBy(s.inventoryItems.name);
  const stock = items.length ? await db.select({ i: s.stockMovements.itemId, n: sql<number>`coalesce(sum(${s.stockMovements.qty}), 0)::int` }).from(s.stockMovements).where(inArray(s.stockMovements.itemId, items.map((x) => x.id))).groupBy(s.stockMovements.itemId) : [];
  return items.map((it) => {
    const n = stock.find((x) => x.i === it.id)?.n ?? 0;
    return { id: it.id, name: it.name, unit: it.unit, reorderLevel: it.reorderLevel, supplierId: opt(it.supplierId), campusId: opt(it.campusId), inStock: n, low: n <= it.reorderLevel };
  });
}

async function leaveOut(rows: { r: typeof s.leaveRequests.$inferSelect; name: string }[]) {
  return rows.map(({ r, name }) => ({
    id: r.id, staffId: r.membershipId, staffName: name, type: r.type, startsOn: r.startsOn, endsOn: r.endsOn, days: r.days, reason: opt(r.reason), status: r.status, note: opt(r.note), createdAt: ts(r.createdAt),
  }));
}

/** Hostel, transport, inventory and staff on the developer API (D-EDU-104). */
export function batch2Routes(r: ConnectRouter) {
  r.service(HostelService, {
    async listHostels(_req, hc) {
      const ctx = need(hc, "hostel.manage", "The hostel");
      return { hostels: await hostelsOut(ctx.school.id) };
    },
    async addHostel(req, hc) {
      const ctx = need(hc, "hostel.manage", "The hostel");
      const before = new Set((await db.select({ id: s.hostels.id }).from(s.hostels).where(eq(s.hostels.schoolId, ctx.school.id))).map((x) => x.id));
      await runAction(addHostel, { name: req.name, gender: req.gender, wardenName: req.wardenName ?? "", campusId: req.campusId ?? "" });
      const h = await made(before, await db.select().from(s.hostels).where(eq(s.hostels.schoolId, ctx.school.id)));
      if (!h) throw notFound("The hostel was saved but couldn't be read back.");
      return { hostel: (await hostelsOut(ctx.school.id, h.id))[0] };
    },
    async addRoom(req, hc) {
      const ctx = need(hc, "hostel.manage", "The hostel");
      const hostelId = uuid(req.hostelId, "hostel_id", true)!;
      if (!(await db.query.hostels.findFirst({ where: and(eq(s.hostels.id, hostelId), eq(s.hostels.schoolId, ctx.school.id)) }))) throw notFound("No hostel with that id.");
      const before = new Set((await db.select({ id: s.rooms.id }).from(s.rooms).where(eq(s.rooms.hostelId, hostelId))).map((x) => x.id));
      await runAction(addRoom, { hostelId, name: req.name, beds: req.beds });
      const room = await made(before, await db.select().from(s.rooms).where(eq(s.rooms.hostelId, hostelId)));
      if (!room) throw notFound("The room was saved but couldn't be read back.");
      return { room: { id: room.id, name: room.name, beds: room.beds, allocations: [] } };
    },
    async allocateBed(req, hc) {
      const ctx = need(hc, "hostel.manage", "The hostel");
      const roomId = uuid(req.roomId, "room_id", true)!, studentId = uuid(req.studentId, "student_id", true)!;
      const note = await runAction(allocate, { roomId, studentId });
      const [a] = await db.select({ a: s.bedAllocations, f: s.students.firstName, l: s.students.lastName }).from(s.bedAllocations).innerJoin(s.students, eq(s.students.id, s.bedAllocations.studentId))
        .where(and(eq(s.bedAllocations.schoolId, ctx.school.id), eq(s.bedAllocations.studentId, studentId), isNull(s.bedAllocations.checkedOutAt)));
      return { allocation: { id: a.a.id, bed: a.a.bed, studentId, studentName: `${a.f} ${a.l}`, checkedInAt: ts(a.a.checkedInAt) }, note };
    },
    async checkInOut(req, hc) {
      need(hc, "hostel.manage", "The hostel");
      if (!["in", "out"].includes(req.action)) throw invalid("action must be in or out.");
      return { note: await runAction(checkInOut, { id: uuid(req.allocationId, "allocation_id", true), action: req.action }) };
    },
    async listIncidents(req, hc) {
      const ctx = need(hc, "hostel.manage", "The hostel"), p = page(req.page);
      const where: SQL[] = [eq(s.hostelIncidents.schoolId, ctx.school.id)];
      const hostelId = uuid(req.hostelId, "hostel_id");
      if (hostelId) where.push(eq(s.hostelIncidents.hostelId, hostelId));
      const [rows, [{ n }]] = await Promise.all([
        db.select().from(s.hostelIncidents).where(and(...where)).orderBy(desc(s.hostelIncidents.createdAt)).limit(p.limit).offset(p.offset),
        db.select({ n: count() }).from(s.hostelIncidents).where(and(...where)),
      ]);
      return { incidents: rows.map((x) => ({ id: x.id, hostelId: x.hostelId, studentId: opt(x.studentId), note: x.note, createdAt: ts(x.createdAt) })), page: pageInfo(p, rows.length, n) };
    },
    async addIncident(req, hc) {
      const ctx = need(hc, "hostel.manage", "The hostel");
      const started = new Date(Date.now() - 1000);
      await runAction(addIncident, { hostelId: uuid(req.hostelId, "hostel_id", true), studentId: uuid(req.studentId, "student_id") ?? "", note: req.note });
      const [x] = await db.select().from(s.hostelIncidents).where(and(eq(s.hostelIncidents.schoolId, ctx.school.id), eq(s.hostelIncidents.by, ctx.user.id), gte(s.hostelIncidents.createdAt, started))).orderBy(desc(s.hostelIncidents.createdAt)).limit(1);
      if (!x) throw notFound("The incident was saved but couldn't be read back.");
      return { incident: { id: x.id, hostelId: x.hostelId, studentId: opt(x.studentId), note: x.note, createdAt: ts(x.createdAt) } };
    },
  });

  r.service(TransportService, {
    async listVehicles(_req, hc) {
      const ctx = need(hc, "transport.manage", "Transport");
      const rows = await db.select().from(s.vehicles).where(eq(s.vehicles.schoolId, ctx.school.id)).orderBy(s.vehicles.regNo);
      return { vehicles: rows.map((v) => ({ id: v.id, regNo: v.regNo, capacity: v.capacity, driverName: v.driverName, driverPhone: v.driverPhone })) };
    },
    async addVehicle(req, hc) {
      const ctx = need(hc, "transport.manage", "Transport");
      await runAction(addVehicle, { regNo: req.regNo, capacity: req.capacity, driverName: req.driverName, driverPhone: req.driverPhone });
      const v = await db.query.vehicles.findFirst({ where: and(eq(s.vehicles.schoolId, ctx.school.id), eq(s.vehicles.regNo, req.regNo.trim().toUpperCase())) });
      if (!v) throw notFound("The vehicle was saved but couldn't be read back.");
      return { vehicle: { id: v.id, regNo: v.regNo, capacity: v.capacity, driverName: v.driverName, driverPhone: v.driverPhone } };
    },
    async listRoutes(_req, hc) {
      const ctx = need(hc, "transport.manage", "Transport");
      return { routes: await routesOut(ctx.school.id) };
    },
    async addRoute(req, hc) {
      const ctx = need(hc, "transport.manage", "Transport");
      if (req.stops.some((x) => x.includes(","))) throw invalid("A stop's name can't contain a comma.");
      const before = new Set((await db.select({ id: s.routes.id }).from(s.routes).where(eq(s.routes.schoolId, ctx.school.id))).map((x) => x.id));
      await runAction(addRoute, { name: req.name, vehicleId: uuid(req.vehicleId, "vehicle_id") ?? "", stops: req.stops.join(","), termFee: String(req.termFee), campusId: req.campusId ?? "" });
      const made1 = await made(before, await db.select({ id: s.routes.id }).from(s.routes).where(eq(s.routes.schoolId, ctx.school.id)));
      const route = made1 && (await routesOut(ctx.school.id)).find((x) => x.id === made1.id);
      if (!route) throw notFound("The route was saved but couldn't be read back.");
      return { route };
    },
    async assignRider(req, hc) {
      need(hc, "transport.manage", "Transport");
      return { note: await runAction(assignStudent, { studentId: uuid(req.studentId, "student_id", true), routeId: uuid(req.routeId, "route_id", true), stop: req.stop }) };
    },
    async logRide(req, hc) {
      need(hc, "transport.manage", "Transport");
      const ids = req.studentIds.map((x, i) => uuid(x, `student_ids[${i}]`, true)!);
      return { note: await runAction(logRide, { routeId: uuid(req.routeId, "route_id", true), event: req.event, studentId: ids }) };
    },
    async listRideLogs(req, hc) {
      const ctx = need(hc, "transport.manage", "Transport");
      const day = req.date || todayUG();
      if (!isDay(day)) throw invalid("date must be YYYY-MM-DD.");
      const routeId = uuid(req.routeId, "route_id");
      const rows = await db.select().from(s.transportLogs).where(and(eq(s.transportLogs.schoolId, ctx.school.id), gte(s.transportLogs.at, fromKampala(day)), lt(s.transportLogs.at, fromKampala(addDays(day, 1))), routeId ? eq(s.transportLogs.routeId, routeId) : undefined))
        .orderBy(s.transportLogs.at).limit(5000);
      return { logs: rows.map((x) => ({ id: x.id, routeId: x.routeId, studentId: x.studentId, event: x.event, at: ts(x.at) })) };
    },
  });

  r.service(InventoryService, {
    async listItems(_req, hc) {
      const ctx = need(hc, "inventory.manage", "The stores");
      const limit = campusLimit(ctx.memberships, ctx.user.systemRole);
      return { items: (await itemsOut(ctx.school.id)).filter((x) => inCampus(x.campusId ?? null, limit)) };
    },
    async addItem(req, hc) {
      const ctx = need(hc, "inventory.manage", "The stores");
      const before = new Set((await db.select({ id: s.inventoryItems.id }).from(s.inventoryItems).where(eq(s.inventoryItems.schoolId, ctx.school.id))).map((x) => x.id));
      await runAction(addItem, { name: req.name, unit: req.unit, reorderLevel: req.reorderLevel, supplierId: uuid(req.supplierId, "supplier_id") ?? "", openingStock: req.openingStock, campusId: req.campusId ?? "" });
      const it = await made(before, await db.select({ id: s.inventoryItems.id }).from(s.inventoryItems).where(eq(s.inventoryItems.schoolId, ctx.school.id)));
      if (!it) throw notFound("The item was saved but couldn't be read back.");
      return { item: (await itemsOut(ctx.school.id, [it.id]))[0] };
    },
    async listSuppliers(_req, hc) {
      const ctx = need(hc, "inventory.manage", "The stores");
      const rows = await db.select().from(s.suppliers).where(eq(s.suppliers.schoolId, ctx.school.id)).orderBy(s.suppliers.name);
      return { suppliers: rows.map((x) => ({ id: x.id, name: x.name, phone: opt(x.phone), email: opt(x.email) })) };
    },
    async addSupplier(req, hc) {
      const ctx = need(hc, "inventory.manage", "The stores");
      const before = new Set((await db.select({ id: s.suppliers.id }).from(s.suppliers).where(eq(s.suppliers.schoolId, ctx.school.id))).map((x) => x.id));
      await runAction(addSupplier, { name: req.name, phone: req.phone ?? "", email: req.email ?? "" });
      const x = await made(before, await db.select().from(s.suppliers).where(eq(s.suppliers.schoolId, ctx.school.id)));
      if (!x) throw notFound("The supplier was saved but couldn't be read back.");
      return { supplier: { id: x.id, name: x.name, phone: opt(x.phone), email: opt(x.email) } };
    },
    async moveStock(req, hc) {
      const ctx = need(hc, "inventory.manage", "The stores");
      const itemId = uuid(req.itemId, "item_id", true)!;
      const note = await runAction(moveStock, { itemId, kind: req.kind, qty: req.qty, department: req.department ?? "", note: req.note ?? "" });
      return { item: (await itemsOut(ctx.school.id, [itemId]))[0], note };
    },
    async listMovements(req, hc) {
      const ctx = need(hc, "inventory.manage", "The stores"), p = page(req.page);
      const where: SQL[] = [eq(s.stockMovements.schoolId, ctx.school.id)];
      const itemId = uuid(req.itemId, "item_id");
      if (itemId) where.push(eq(s.stockMovements.itemId, itemId));
      const [rows, [{ n }]] = await Promise.all([
        db.select().from(s.stockMovements).where(and(...where)).orderBy(desc(s.stockMovements.createdAt)).limit(p.limit).offset(p.offset),
        db.select({ n: count() }).from(s.stockMovements).where(and(...where)),
      ]);
      return { movements: rows.map((x) => ({ id: x.id, itemId: x.itemId, qty: x.qty, kind: x.kind, department: opt(x.department), note: opt(x.note), createdAt: ts(x.createdAt) })), page: pageInfo(p, rows.length, n) };
    },
  });

  r.service(StaffService, {
    async listStaff(_req, hc) {
      const ctx = need(hc, "hr.manage", "Staff records");
      const rows = await db.select({ m: s.memberships, u: s.users, p: s.staffProfiles }).from(s.memberships).innerJoin(s.users, eq(s.users.id, s.memberships.userId))
        .leftJoin(s.staffProfiles, eq(s.staffProfiles.membershipId, s.memberships.id))
        .where(and(eq(s.memberships.schoolId, ctx.school.id), inArray(s.memberships.role, ["staff", "hod", "institution_admin"]))).orderBy(s.users.name);
      return {
        staff: rows.map(({ m, u, p }) => ({ id: m.id, userId: u.id, name: u.name, email: u.email, role: m.role, department: opt(m.department), staffNo: opt(p?.staffNo), jobTitle: opt(p?.jobTitle), contractType: opt(p?.contractType), campusId: opt(m.campusId) })),
      };
    },
    async listStaffAttendance(req, hc) {
      const ctx = need(hc, "hr.manage", "Staff records");
      if (!isDay(req.date)) throw invalid("date must be YYYY-MM-DD.");
      const rows = await db.select().from(s.staffAttendance).where(and(eq(s.staffAttendance.schoolId, ctx.school.id), eq(s.staffAttendance.date, req.date)));
      return { records: rows.map((x) => ({ staffId: x.membershipId, date: x.date, status: x.status })) };
    },
    async markStaffAttendance(req, hc) {
      const ctx = need(hc, "hr.manage", "Staff records");
      if (!isDay(req.date)) throw invalid("date must be YYYY-MM-DD.");
      if (!req.marks.length) throw invalid("Give at least one mark.");
      const mine = new Set((await db.select({ id: s.memberships.id }).from(s.memberships).where(eq(s.memberships.schoolId, ctx.school.id))).map((x) => x.id));
      const fields: Record<string, string> = { date: req.date };
      for (const [i, m] of req.marks.entries()) {
        const id = uuid(m.staffId, `marks[${i}].staff_id`, true)!;
        if (!mine.has(id)) throw invalid(`marks[${i}].staff_id isn't staff of this school.`);
        if (!["present", "late", "absent", "excused"].includes(m.status)) throw invalid(`marks[${i}].status must be present, late, absent or excused.`);
        fields[`m.${id}`] = m.status;
      }
      return { note: await runAction(markStaff, fields) };
    },
    async listLeave(req, hc) {
      const { ctx } = callOf(hc);
      const isAdmin = ctx.roles.has("institution_admin") || ctx.user.systemRole === "system_admin" || ctx.user.systemRole === "system_master";
      const hodDepts = ctx.memberships.filter((m) => m.role === "hod").map((m) => m.department).filter((d): d is string => !!d);
      const mineIds = ctx.memberships.map((m) => m.id);
      const who = isAdmin ? undefined : or(inArray(s.leaveRequests.membershipId, mineIds), hodDepts.length ? inArray(s.memberships.department, hodDepts) : undefined);
      const rows = await db.select({ r: s.leaveRequests, name: s.users.name }).from(s.leaveRequests).innerJoin(s.memberships, eq(s.memberships.id, s.leaveRequests.membershipId)).innerJoin(s.users, eq(s.users.id, s.memberships.userId))
        .where(and(eq(s.leaveRequests.schoolId, ctx.school.id), who, req.status ? eq(s.leaveRequests.status, req.status as "pending") : undefined)).orderBy(desc(s.leaveRequests.createdAt)).limit(500);
      return { requests: await leaveOut(rows) };
    },
    async requestLeave(req) {
      return { note: await runAction(requestLeave, { type: req.type, startsOn: req.startsOn, endsOn: req.endsOn, reason: req.reason ?? "" }) };
    },
    async decideLeave(req, hc) {
      const { ctx } = callOf(hc);
      const id = uuid(req.id, "id", true)!;
      if (!["approve", "reject"].includes(req.decision)) throw invalid("decision must be approve or reject.");
      const note = await runAction(decideLeave, { id, decision: req.decision, note: req.note ?? "" });
      const rows = await db.select({ r: s.leaveRequests, name: s.users.name }).from(s.leaveRequests).innerJoin(s.memberships, eq(s.memberships.id, s.leaveRequests.membershipId)).innerJoin(s.users, eq(s.users.id, s.memberships.userId))
        .where(and(eq(s.leaveRequests.id, id), eq(s.leaveRequests.schoolId, ctx.school.id)));
      return { request: (await leaveOut(rows))[0], note };
    },
  });
}
