import type { Metadata } from "next";
import Link from "next/link";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { staffOf } from "@/lib/staff";
import { todayUG } from "@/lib/queries";
import { formatUGX } from "@/lib/money";
import { QuickForm, RowAction } from "@/components/quick-form";
import { decideLeave, markStaff, requestLeave, saveProfile } from "./actions";
import { StaffRegister } from "./register";

export const metadata: Metadata = { title: "HR and staff" };
const LEAVE = ["annual", "sick", "maternity", "paternity", "compassionate", "study", "unpaid"];
const lines = (x: { name: string; amount: number }[] | undefined) => (x ?? []).map((l) => `${l.name}: ${l.amount}`).join(", ");

export default async function HR({ searchParams }: PageProps<"/hr">) {
  const ctx = await requirePage("hr.manage", "hr.self", "leave.approve");
  const sp = await searchParams;
  const tab = typeof sp.tab === "string" ? sp.tab : ctx.perms.has("hr.manage") ? "staff" : "me";
  const staff = await staffOf(ctx.school.id);
  const me = ctx.memberships.find((m) => ["institution_admin", "hod", "staff"].includes(m.role));
  const edit = typeof sp.edit === "string" ? staff.find((x) => x.id === sp.edit) : undefined;
  const tabs = [
    ...(ctx.perms.has("hr.manage") ? [["staff", "Staff directory"], ["attendance", "Staff attendance"]] : []),
    ...(ctx.perms.has("leave.approve") ? [["approvals", "Leave approvals"]] : []),
    ...(me ? [["me", "My leave and payslips"]] : []),
  ];

  let body: React.ReactNode = null;
  if (tab === "staff" && ctx.perms.has("hr.manage")) {
    body = (<>
      <QuickForm key={edit?.id ?? "new"} action={saveProfile} title={edit ? `Edit ${edit.name}` : "Add or update a staff record"} reset={!edit} submit="Save staff record"
        fields={[
          { name: "membershipId", label: "Staff member", type: "select", required: true, defaultValue: edit?.id, options: staff.map((x) => ({ value: x.id, label: `${x.name} (${x.role.replace("_", " ")})` })) },
          { name: "staffNo", label: "Staff number", required: true, defaultValue: edit?.profile?.staffNo },
          { name: "jobTitle", label: "Job title", required: true, defaultValue: edit?.profile?.jobTitle },
          { name: "contractType", label: "Contract", type: "select", required: true, defaultValue: edit?.profile?.contractType ?? "permanent", options: ["permanent", "contract", "part_time", "volunteer"].map((v) => ({ value: v, label: v.replace("_", " ") })) },
          { name: "startDate", label: "Start date", type: "date", required: true, defaultValue: edit?.profile?.startDate },
          { name: "endDate", label: "Contract end", type: "date", defaultValue: edit?.profile?.endDate ?? undefined },
          { name: "basicSalary", label: `Basic salary (${ctx.school.currency}/month)`, type: "number", required: true, defaultValue: edit?.profile?.basicSalary },
          { name: "annualLeaveDays", label: "Annual leave days", type: "number", defaultValue: edit?.profile?.annualLeaveDays ?? 21 },
          { name: "allowances", label: "Allowances (Name: amount, …)", placeholder: "Housing: 300000, Transport: 100000", wide: true, defaultValue: lines(edit?.profile?.allowances) },
          { name: "deductions", label: "Other deductions (loans, SACCO)", placeholder: "SACCO: 50000", wide: true, defaultValue: lines(edit?.profile?.deductions) },
          { name: "payMethod", label: "Paid by", type: "select", required: true, defaultValue: edit?.profile?.payMethod ?? "bank", options: [{ value: "bank", label: "Bank" }, { value: "mobile_money", label: "Mobile money" }, { value: "cash", label: "Cash" }] },
          { name: "bankName", label: "Bank", defaultValue: edit?.profile?.bankName ?? undefined },
          { name: "accountNo", label: "Account number", defaultValue: edit?.profile?.accountNo ?? undefined },
          { name: "momoPhone", label: "Mobile money number", type: "tel", defaultValue: edit?.profile?.momoPhone ?? undefined },
          { name: "nssfNo", label: "NSSF number", defaultValue: edit?.profile?.nssfNo ?? undefined },
          { name: "tin", label: "TIN", defaultValue: edit?.profile?.tin ?? undefined },
        ]} />
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>Name</th><th>Role</th><th>Job</th><th>Contract</th><th className="text-right">Basic</th><th>Pay to</th><th /></tr></thead>
          <tbody>{staff.map((x) => (
            <tr key={x.id}>
              <td><div className="font-medium">{x.name}</div><div className="text-xs text-stone-500">{x.profile?.staffNo ?? "No HR record"} · {x.email}</div></td>
              <td className="capitalize">{x.role.replace("_", " ")}{x.department ? ` · ${x.department}` : ""}</td>
              <td>{x.profile?.jobTitle ?? "—"}</td>
              <td>{x.profile ? `${x.profile.contractType.replace("_", " ")}${x.profile.endDate ? ` to ${x.profile.endDate}` : ""}` : "—"}</td>
              <td className="text-right">{x.profile ? formatUGX(x.profile.basicSalary, ctx.school.currency) : "—"}</td>
              <td className="text-xs">{x.profile?.payMethod === "mobile_money" ? x.profile.momoPhone : x.profile?.payMethod === "bank" ? `${x.profile.bankName ?? ""} ${x.profile.accountNo ?? ""}` : x.profile?.payMethod ?? ""}</td>
              <td><Link className="text-xs text-brand-700" href={`/hr?tab=staff&edit=${x.id}`}>Edit</Link></td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </>);
  } else if (tab === "attendance" && ctx.perms.has("hr.manage")) {
    const date = typeof sp.date === "string" ? sp.date : todayUG();
    const marks = await db.select().from(s.staffAttendance).where(and(eq(s.staffAttendance.schoolId, ctx.school.id), eq(s.staffAttendance.date, date)));
    const onLeave = await db.select({ id: s.leaveRequests.membershipId }).from(s.leaveRequests).where(and(eq(s.leaveRequests.schoolId, ctx.school.id), eq(s.leaveRequests.status, "approved")))
      .then((r) => r.map((x) => x.id));
    body = (<>
      <form className="card flex items-end gap-3"><input type="hidden" name="tab" value="attendance" />
        <div><label className="label">Date</label><input type="date" name="date" defaultValue={date} max={todayUG()} className="input w-auto" /></div><button className="btn-secondary">Open</button></form>
      <StaffRegister action={markStaff} date={date} rows={staff.map((x) => ({ id: x.id, name: x.name, sub: x.profile?.jobTitle ?? x.role, status: marks.find((m) => m.membershipId === x.id)?.status ?? (onLeave.includes(x.id) ? "excused" : "") }))} />
    </>);
  } else if (tab === "approvals" && ctx.perms.has("leave.approve")) {
    const rows = await db.select({ r: s.leaveRequests, name: s.users.name, dept: s.memberships.department, role: s.memberships.role }).from(s.leaveRequests)
      .innerJoin(s.memberships, eq(s.memberships.id, s.leaveRequests.membershipId)).innerJoin(s.users, eq(s.users.id, s.memberships.userId))
      .where(eq(s.leaveRequests.schoolId, ctx.school.id)).orderBy(desc(s.leaveRequests.createdAt)).limit(100);
    body = (
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>Staff</th><th>Leave</th><th>Dates</th><th>Status</th><th /></tr></thead>
          <tbody>{rows.map(({ r, name, dept }) => (
            <tr key={r.id}>
              <td><div className="font-medium">{name}</div><div className="text-xs text-stone-500">{dept ?? ""}</div></td>
              <td className="capitalize">{r.type} · {r.days} days{r.reason && <div className="text-xs text-stone-500">{r.reason}</div>}</td>
              <td className="text-xs">{r.startsOn} to {r.endsOn}</td>
              <td><span className="badge">{r.status.replace("_", " ")}</span></td>
              <td className="space-x-1 whitespace-nowrap">{(r.status === "pending" || r.status === "hod_approved") && (<>
                <RowAction action={decideLeave} hidden={{ id: r.id, decision: "approve" }} label="Approve" />
                <RowAction action={decideLeave} hidden={{ id: r.id, decision: "reject" }} label="Reject" />
              </>)}</td>
            </tr>
          ))}</tbody>
        </table>
        {!rows.length && <p className="muted">No leave requests.</p>}
      </div>
    );
  } else if (me) {
    const [mine, slips, prof] = await Promise.all([
      db.select().from(s.leaveRequests).where(eq(s.leaveRequests.membershipId, me.id)).orderBy(desc(s.leaveRequests.createdAt)),
      db.select({ p: s.payslips, month: s.payrollRuns.month, status: s.payrollRuns.status }).from(s.payslips).innerJoin(s.payrollRuns, eq(s.payrollRuns.id, s.payslips.runId))
        .where(and(eq(s.payslips.membershipId, me.id), inArray(s.payrollRuns.status, ["approved", "paid"]))).orderBy(desc(s.payrollRuns.month)),
      db.query.staffProfiles.findFirst({ where: eq(s.staffProfiles.membershipId, me.id) }),
    ]);
    const year = todayUG().slice(0, 4);
    const used = mine.filter((r) => r.type === "annual" && r.startsOn.startsWith(year) && ["pending", "hod_approved", "approved"].includes(r.status)).reduce((a, r) => a + r.days, 0);
    body = (<>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <QuickForm action={requestLeave} title="Request leave" submit="Send request" cols={3} fields={[
            { name: "type", label: "Type", type: "select", required: true, defaultValue: "annual", options: LEAVE.map((v) => ({ value: v, label: v[0].toUpperCase() + v.slice(1) })) },
            { name: "startsOn", label: "From", type: "date", required: true },
            { name: "endsOn", label: "To", type: "date", required: true },
            { name: "reason", label: "Reason (optional)", wide: true },
          ]} />
        </div>
        <div className="card"><div className="text-xs uppercase text-stone-500">Annual leave left in {year}</div>
          <div className="text-3xl font-semibold">{(prof?.annualLeaveDays ?? 21) - used}</div><div className="muted">of {prof?.annualLeaveDays ?? 21} days</div></div>
      </div>
      <div className="card overflow-x-auto"><h2 className="mb-2 font-semibold">My requests</h2>
        <table className="table"><tbody>{mine.map((r) => <tr key={r.id}><td className="capitalize">{r.type}</td><td>{r.startsOn} to {r.endsOn}</td><td>{r.days} days</td><td><span className="badge">{r.status.replace("_", " ")}</span></td></tr>)}</tbody></table>
        {!mine.length && <p className="muted">None yet.</p>}</div>
      <div className="card overflow-x-auto"><h2 className="mb-2 font-semibold">My payslips</h2>
        <table className="table"><thead><tr><th>Month</th><th className="text-right">Gross</th><th className="text-right">PAYE</th><th className="text-right">NSSF</th><th className="text-right">Net</th><th /></tr></thead>
          <tbody>{slips.map(({ p, month }) => <tr key={p.id}><td>{month}</td><td className="text-right">{formatUGX(p.gross, ctx.school.currency)}</td><td className="text-right">{formatUGX(p.paye, ctx.school.currency)}</td><td className="text-right">{formatUGX(p.nssfEmployee, ctx.school.currency)}</td><td className="text-right font-medium">{formatUGX(p.net, ctx.school.currency)}</td>
            <td><Link className="text-xs text-brand-700" href={`/payroll/slip/${p.id}`}>View</Link></td></tr>)}</tbody></table>
        {!slips.length && <p className="muted">No payslips yet.</p>}</div>
    </>);
  }

  return (
    <div className="space-y-6">
      <div><h1 className="h1">HR and staff</h1><p className="muted">Staff records, attendance and leave. Leave goes to the HOD, then the Institution Admin.</p></div>
      <nav className="flex gap-2">{tabs.map(([k, l]) => <Link key={k} href={`/hr?tab=${k}`} className={tab === k ? "btn btn-sm" : "btn-secondary btn-sm"}>{l}</Link>)}</nav>
      {body}
    </div>
  );
}
