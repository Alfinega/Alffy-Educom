import type { Metadata } from "next";
import { desc, eq, inArray, isNull, and } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { studentOptions } from "@/lib/staff";
import { QuickForm, RowAction } from "@/components/quick-form";
import { campusLimit, inCampus } from "@/lib/campus-rules";
import { campusesOf } from "@/lib/queries";
import { addHostel, addIncident, addRoom, allocate, checkInOut } from "./actions";

export const metadata: Metadata = { title: "Hostel" };

export default async function Hostel() {
  const ctx = await requirePage("hostel.manage");
  const limit = campusLimit(ctx.memberships, ctx.user.systemRole);
  const campuses = await campusesOf(ctx.school.id);
  const hostels = (await db.select().from(s.hostels).where(eq(s.hostels.schoolId, ctx.school.id))).filter((h) => inCampus(h.campusId, limit));
  const ids = hostels.map((h) => h.id).concat("00000000-0000-0000-0000-000000000000");
  const [rooms, allocs, incidents, students] = await Promise.all([
    db.select().from(s.rooms).where(inArray(s.rooms.hostelId, ids)).orderBy(s.rooms.name),
    db.select({ a: s.bedAllocations, first: s.students.firstName, last: s.students.lastName }).from(s.bedAllocations).innerJoin(s.students, eq(s.students.id, s.bedAllocations.studentId))
      .where(and(eq(s.bedAllocations.schoolId, ctx.school.id), isNull(s.bedAllocations.checkedOutAt))),
    db.select({ i: s.hostelIncidents, first: s.students.firstName }).from(s.hostelIncidents).leftJoin(s.students, eq(s.students.id, s.hostelIncidents.studentId))
      .where(eq(s.hostelIncidents.schoolId, ctx.school.id)).orderBy(desc(s.hostelIncidents.createdAt)).limit(15),
    studentOptions(ctx.school.id),
  ]);
  const boarders = students.filter((x) => x.studentType === "boarding");
  const housed = new Set(allocs.map((a) => a.a.studentId));
  const beds = rooms.reduce((a, r) => a + r.beds, 0);
  return (
    <div className="space-y-6">
      <div><h1 className="h1">Hostel</h1><p className="muted">{allocs.length} of {beds} beds taken · {boarders.filter((b) => !housed.has(b.id)).length} boarders without a bed. Boarding fees come from the fee structure.</p></div>
      <div className="grid gap-4 lg:grid-cols-3">
        <QuickForm action={addHostel} title="Add a hostel" cols={1} fields={[{ name: "name", label: "Name", required: true }, { name: "gender", label: "For", type: "select", required: true, options: [{ value: "female", label: "Girls" }, { value: "male", label: "Boys" }, { value: "mixed", label: "Mixed" }] }, { name: "wardenName", label: "Warden / matron" }, ...(campuses.length > 1 ? [{ name: "campusId", label: "Campus (blank = every campus)", type: "select" as const, options: campuses.filter((c) => inCampus(c.id, limit)).map((c) => ({ value: c.id, label: c.name })) }] : [])]} />
        <QuickForm action={addRoom} title="Add a room" cols={1} fields={[{ name: "hostelId", label: "Hostel", type: "select", required: true, options: hostels.map((h) => ({ value: h.id, label: h.name })) }, { name: "name", label: "Room", required: true }, { name: "beds", label: "Beds", type: "number", required: true }]} />
        <QuickForm action={allocate} title="Allocate a bed" cols={1} fields={[
          { name: "studentId", label: "Boarder", type: "select", required: true, options: boarders.filter((b) => !housed.has(b.id)).map((x) => ({ value: x.id, label: x.label })) },
          { name: "roomId", label: "Room", type: "select", required: true, options: rooms.map((r) => ({ value: r.id, label: `${hostels.find((h) => h.id === r.hostelId)?.name} · ${r.name} (${allocs.filter((a) => a.a.roomId === r.id).length}/${r.beds})` })) }]} />
      </div>
      {hostels.map((h) => (
        <div key={h.id} className="card space-y-3">
          <div className="flex justify-between"><h2 className="font-semibold">{h.name}</h2><span className="badge">{h.gender === "mixed" ? "Mixed" : h.gender === "female" ? "Girls" : "Boys"}{h.wardenName ? ` · ${h.wardenName}` : ""}</span></div>
          <div className="grid gap-3 md:grid-cols-3">{rooms.filter((r) => r.hostelId === h.id).map((r) => (
            <div key={r.id} className="rounded-lg border border-stone-200 p-3 text-sm">
              <div className="mb-1 font-medium">Room {r.name}</div>
              {Array.from({ length: r.beds }, (_, i) => i + 1).map((b) => {
                const a = allocs.find((x) => x.a.roomId === r.id && x.a.bed === b);
                return <div key={b} className="flex items-center justify-between gap-2 py-0.5 text-xs"><span>Bed {b}: {a ? `${a.first} ${a.last}` : <span className="text-stone-400">free</span>}</span>
                  {a && <span className="space-x-1">{!a.a.checkedInAt && <RowAction action={checkInOut} hidden={{ id: a.a.id, action: "in" }} label="Check in" />}<RowAction action={checkInOut} hidden={{ id: a.a.id, action: "out" }} label="Check out" /></span>}</div>;
              })}
            </div>
          ))}</div>
          <QuickForm action={addIncident} hidden={{ hostelId: h.id }} submit="Record incident" cols={3} fields={[{ name: "studentId", label: "Student (optional)", type: "select", options: allocs.filter((a) => rooms.find((r) => r.id === a.a.roomId)?.hostelId === h.id).map((a) => ({ value: a.a.studentId, label: `${a.first} ${a.last}` })) }, { name: "note", label: "What happened", required: true, wide: true }]} button="btn-secondary" />
        </div>
      ))}
      {incidents.length > 0 && <div className="card"><h2 className="mb-2 font-semibold">Incident notes</h2>
        <table className="table"><tbody>{incidents.map(({ i, first }) => <tr key={i.id}><td className="text-xs">{i.createdAt.toLocaleDateString("en-GB")}</td><td>{first ?? "—"}</td><td>{i.note}</td></tr>)}</tbody></table></div>}
    </div>
  );
}
