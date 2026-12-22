import type { Metadata } from "next";
import { desc, eq, inArray } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { studentOptions } from "@/lib/staff";
import { formatUGX } from "@/lib/money";
import { QuickForm } from "@/components/quick-form";
import { campusLimit, inCampus } from "@/lib/campus-rules";
import { campusesOf } from "@/lib/queries";
import { addRoute, addVehicle, assignStudent, logRide } from "./actions";
import { RideLog } from "./ride-log";

export const metadata: Metadata = { title: "Transport" };

export default async function Transport() {
  const ctx = await requirePage("transport.manage");
  const limit = campusLimit(ctx.memberships, ctx.user.systemRole);
  const campuses = await campusesOf(ctx.school.id);
  const [vehicles, routes, riders, students] = await Promise.all([
    db.select().from(s.vehicles).where(eq(s.vehicles.schoolId, ctx.school.id)),
    db.select().from(s.routes).where(eq(s.routes.schoolId, ctx.school.id)).then((rs) => rs.filter((r) => inCampus(r.campusId, limit))),
    db.select({ a: s.routeAssignments, first: s.students.firstName, last: s.students.lastName }).from(s.routeAssignments).innerJoin(s.students, eq(s.students.id, s.routeAssignments.studentId)).where(eq(s.students.schoolId, ctx.school.id)),
    studentOptions(ctx.school.id),
  ]);
  const logs = routes.length ? await db.select({ l: s.transportLogs, first: s.students.firstName }).from(s.transportLogs).innerJoin(s.students, eq(s.students.id, s.transportLogs.studentId))
    .where(inArray(s.transportLogs.routeId, routes.map((r) => r.id))).orderBy(desc(s.transportLogs.at)).limit(20) : [];
  const veh = new Map(vehicles.map((v) => [v.id, v]));
  return (
    <div className="space-y-6">
      <div><h1 className="h1">Transport</h1><p className="muted">Routes, vehicles, riders and boarding logs. Route fees go onto each rider&apos;s term invoice.</p></div>
      <div className="grid gap-4 lg:grid-cols-2">
        <QuickForm action={addVehicle} title="Add a vehicle" cols={2} fields={[
          { name: "regNo", label: "Registration", required: true, placeholder: "UBA 123X" }, { name: "capacity", label: "Seats", type: "number", required: true },
          { name: "driverName", label: "Driver", required: true }, { name: "driverPhone", label: "Driver phone", type: "tel", required: true }]} />
        <QuickForm action={addRoute} title="Add a route" cols={2} fields={[
          { name: "name", label: "Route name", required: true, placeholder: "Entebbe Road" },
          { name: "vehicleId", label: "Vehicle", type: "select", options: vehicles.map((v) => ({ value: v.id, label: v.regNo })) },
          { name: "stops", label: "Stops (comma separated)", required: true, placeholder: "Kajjansi, Lweza, Kitende", wide: true },
          { name: "termFee", label: `Fee per term (${ctx.school.currency})`, type: "number", required: true },
          ...(campuses.length > 1 ? [{ name: "campusId", label: "Campus (blank = every campus)", type: "select" as const, options: campuses.filter((c) => inCampus(c.id, limit)).map((c) => ({ value: c.id, label: c.name })) }] : [])]} />
      </div>
      <QuickForm action={assignStudent} title="Assign a student to a route" cols={3} fields={[
        { name: "studentId", label: "Student", type: "select", required: true, options: students.map((x) => ({ value: x.id, label: x.label })) },
        { name: "routeId", label: "Route", type: "select", required: true, options: routes.map((r) => ({ value: r.id, label: r.name })) },
        { name: "stop", label: "Stop", required: true, placeholder: "Must match a stop on the route" }]} />
      <div className="grid gap-4 lg:grid-cols-2">
        {routes.map((r) => {
          const v = r.vehicleId ? veh.get(r.vehicleId) : undefined;
          const mine = riders.filter((x) => x.a.routeId === r.id);
          return (
            <div key={r.id} className="card space-y-2">
              <div className="flex justify-between"><h2 className="font-semibold">{r.name}</h2><span className="badge">{formatUGX(r.termFee, ctx.school.currency)} / term</span></div>
              <p className="text-xs text-stone-500">{v ? `${v.regNo} · ${v.driverName} ${v.driverPhone} · ${mine.length}/${v.capacity} seats` : "No vehicle"} · Stops: {r.stops.join(" → ")}</p>
              <RideLog action={logRide} routeId={r.id} riders={mine.map((x) => ({ id: x.a.studentId, name: `${x.first} ${x.last}`, stop: x.a.stop }))} />
            </div>
          );
        })}
      </div>
      {logs.length > 0 && (
        <div className="card"><h2 className="mb-2 font-semibold">Recent boarding and drop-off</h2>
          <table className="table"><tbody>{logs.map(({ l, first }) => <tr key={l.id}><td className="text-xs">{l.at.toLocaleString("en-GB", { timeZone: "Africa/Kampala" })}</td><td>{first}</td><td>{l.event.replace("_", " ")}</td></tr>)}</tbody></table></div>
      )}
    </div>
  );
}
