import type { Metadata } from "next";
import { KeyAdmin } from "@/components/chat-keys";
import Link from "next/link";
import { redirect } from "next/navigation";
import { and, count, desc, eq, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requireCtx } from "@/lib/auth";
import { waitingFor } from "@/lib/approvals";
import { isSystemStaff, OPERATOR_FUNCTIONS, SYSTEM_ROLE_LABEL } from "@/lib/chain-rules";
import { formatUGX } from "@/lib/money";
import { ROLE_LABEL, type Role } from "@/lib/rbac";
import { RowAction } from "@/components/quick-form";
import { Stat, WaitingCard } from "@/components/waiting";
import { switchSchool } from "@/app/login/actions";
import { addOutage, onboardSchool, releasePayout } from "./actions";
import { QuickForm } from "@/components/quick-form";
import { defaultFirstYear, STAGES } from "@/lib/onboarding-plan";

export const metadata: Metadata = { title: "Platform console" };
const when = (d: Date | null) => d ? d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" }) : "";

/** EDUCOM's own dashboard: System Masters, System Admins and System Operators (levels 1–3). */
export default async function Platform() {
  const ctx = await requireCtx();
  const role = ctx.user.systemRole;
  if (!role) redirect("/dashboard");
  const staff = isSystemStaff(role);
  const fn = role === "system_operator" && ctx.user.systemFunction ? OPERATOR_FUNCTIONS[ctx.user.systemFunction] : null;

  const outages = await db.select({ o: s.serviceOutages, school: s.schools.name }).from(s.serviceOutages).leftJoin(s.schools, eq(s.schools.id, s.serviceOutages.schoolId)).orderBy(desc(s.serviceOutages.startedAt)).limit(10);
  const [waiting, schools, sysPeople, schoolPeople, [users], [kills], [cases], [disputes], payouts, recent] = await Promise.all([
    staff ? waitingFor(ctx) : Promise.resolve([]),
    db.select({
      id: s.schools.id, name: s.schools.name, code: s.schools.code, country: s.schools.country,
      students: sql<number>`(select count(*) from students x where x.school_id = "schools"."id" and x.status = 'active')`,
      staff: sql<number>`(select count(*) from memberships m where m.school_id = "schools"."id" and m.role in ('institution_admin','hod','staff'))`,
      frozen: sql<boolean>`exists (select 1 from kill_switches k where k.school_id = "schools"."id" and k.feature = '*' and k.lifted_at is null and k.status = 'active')`,
    }).from(s.schools).orderBy(s.schools.name),
    db.select({ name: s.users.name, email: s.users.email, role: s.users.systemRole, fn: s.users.systemFunction, mfa: s.users.twoFactorEnabled })
      .from(s.users).where(and(isNotNull(s.users.systemRole), isNull(s.users.deletedAt))).orderBy(s.users.systemRole, s.users.name),
    db.select({ role: s.memberships.role, n: count() }).from(s.memberships).groupBy(s.memberships.role),
    db.select({ n: count() }).from(s.users).where(isNull(s.users.deletedAt)),
    db.select({ n: count() }).from(s.killSwitches).where(and(isNull(s.killSwitches.liftedAt), eq(s.killSwitches.status, "active"))),
    db.select({ n: count() }).from(s.safeguardingCases).where(ne(s.safeguardingCases.status, "closed")),
    db.select({ n: count() }).from(s.purchases).where(eq(s.purchases.state, "DISPUTED")),
    db.select({ st: s.settlements, school: s.schools.name }).from(s.settlements).innerJoin(s.schools, eq(s.schools.id, s.settlements.schoolId))
      .orderBy(desc(s.settlements.createdAt)).limit(20),
    db.select({ a: s.auditLogs, who: s.users.name, school: s.schools.name }).from(s.auditLogs).leftJoin(s.users, eq(s.users.id, s.auditLogs.userId)).leftJoin(s.schools, eq(s.schools.id, s.auditLogs.schoolId))
      .orderBy(desc(s.auditLogs.createdAt)).limit(15),
  ]);
  const nextYear = defaultFirstYear();
  const due = payouts.filter((p) => p.st.status === "scheduled");
  const per = (r: Role) => Number(schoolPeople.find((x) => x.role === r)?.n ?? 0);
  const chain: { level: number; label: string; people: string; scope: string }[] = [
    ...(["system_master", "system_admin", "system_operator"] as const).map((r, i) => {
      const ppl = sysPeople.filter((p) => p.role === r);
      return { level: i + 1, label: SYSTEM_ROLE_LABEL[r], scope: "Whole platform", people: ppl.map((p) => p.name + (p.fn ? ` (${OPERATOR_FUNCTIONS[p.fn]?.label ?? p.fn})` : "")).join(", ") || "Nobody yet" };
    }),
    ...(["institution_admin", "hod", "staff", "student", "parent"] as const).map((r, i) => ({
      level: i + 4, label: ROLE_LABEL[r], scope: { institution_admin: "One school", hod: "One department", staff: "Own classes or office", student: "Own classes", parent: "Own children" }[r], people: `${per(r)} across all schools`,
    })),
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="h1">EDUCOM platform</h1>
        <p className="muted">{SYSTEM_ROLE_LABEL[role]}{fn ? ` · ${fn.label}` : ""}. {fn ? fn.duty : staff ? "You act above every school. Each step that needs a second person is listed under Waiting for you." : ""}</p>
        {role === "system_operator" && <p className="muted mt-1 text-sm">System Operators see the platform read-only and can read the audit log. Approvals stay with System Admins and System Masters.</p>}
      </div>
      {role === "system_master" && <details className="card"><summary className="cursor-pointer font-semibold">Platform chat key</summary>
        <p className="muted my-2 text-sm">Each school&apos;s safeguarding key is also locked to this key, so EDUCOM support can open a chat inside an approved support sign-in, logged message by message. Only System Masters hold copies. Keep at least two.</p>
        <KeyAdmin scope="platform" /></details>}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Schools" value={schools.length} />
        <Stat label="Accounts" value={users.n} />
        <Stat label="Active students" value={schools.reduce((a, x) => a + Number(x.students), 0)} />
        <Stat label="Switched off now" value={kills.n} href={staff ? "/switches" : undefined} />
        <Stat label="Open safeguarding cases" value={cases.n} hint="Handled inside each school" />
        <Stat label="Marketplace disputes" value={disputes.n} />
        <Stat label="Payouts waiting" value={formatUGX(due.reduce((a, p) => a + p.st.amount, 0))} hint={`${due.length} to release`} />
        <Stat label="Audit log" value="Open" href="/audit" />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {staff && <WaitingCard items={waiting} />}
        <section className="card">
          <h2 className="h2 mb-3">The chain of authority</h2>
          <table className="table text-sm"><thead><tr><th>Level</th><th>Role</th><th>Scope</th><th>Who</th></tr></thead>
            <tbody>{chain.map((c) => <tr key={c.level}><td>{c.level}</td><td className="font-medium">{c.label}</td><td>{c.scope}</td><td>{c.people}</td></tr>)}</tbody></table>
          <p className="muted mt-2 text-xs">Parents sit beside the chain: their access follows the link to their child. Nobody can act on an account at their own level or above.</p>
        </section>
      </div>

      <section className="card">
        <h2 className="h2 mb-3">Schools</h2>
        <table className="table"><thead><tr><th>School</th><th>Region</th><th>Students</th><th>Staff</th><th></th></tr></thead>
          <tbody>{schools.map((x) => (
            <tr key={x.id}>
              <td><b>{x.name}</b> <span className="muted text-xs">{x.code}</span>{x.frozen && <span className="badge ml-2">Frozen</span>}</td>
              <td>{x.country}</td><td className="tabular-nums">{x.students}</td><td className="tabular-nums">{x.staff}</td>
              <td className="text-right">{x.id === ctx.school.id ? <span className="muted text-xs">Open now</span> : (
                <form action={switchSchool}><input type="hidden" name="schoolId" value={x.id} /><button className="btn-secondary btn-sm">Open</button></form>)}</td>
            </tr>))}</tbody></table>
      </section>

      {staff && (
        <section id="add-school" className="space-y-2">
          <QuickForm action={onboardSchool} title="Add a school" cols={3} submit="Set up school" fields={[
            { name: "name", label: "School name", required: true, placeholder: "Light High School Seguku" },
            { name: "code", label: "Code (blank = from the name)", placeholder: "LHS-001" },
            { name: "district", label: "District", placeholder: "Wakiso" },
            { name: "address", label: "Address" }, { name: "phone", label: "School phone", type: "tel" }, { name: "email", label: "School email", type: "email" },
            ...STAGES.map((x) => ({ name: `stage_${x.value}`, label: x.label, type: "checkbox" as const, defaultValue: x.value === "lower_secondary" ? 1 : undefined })),
            { name: "yearName", label: "First academic year", required: true, defaultValue: String(nextYear) },
            { name: "yearStarts", label: "Year starts", type: "date", required: true, defaultValue: `${nextYear}-02-01` },
            { name: "yearEnds", label: "Year ends", type: "date", required: true, defaultValue: `${nextYear}-12-03` },
            { name: "adminName", label: "First admin's name", required: true },
            { name: "adminEmail", label: "First admin's email", type: "email", required: true },
            { name: "adminPhone", label: "First admin's phone", type: "tel" },
          ]} />
          <p className="muted text-xs">Uganda first: UGX, three terms with three-week holidays (edit the dates in Settings), one class stream &quot;A&quot; per level on a main campus, starter departments and subjects. The admin adds staff, students and more campuses.</p>
        </section>
      )}

      {staff && (
        <section id="outages" className="card space-y-3">
          <h2 className="h2">Outages and exam time</h2>
          <p className="muted text-xs">Record an outage once it is over. Every student whose e-exam it interrupted gets the lost minutes back, and attempts the system submitted during it are reopened with their saved answers. Times are Kampala time.</p>
          <QuickForm action={addOutage} cols={4} submit="Record outage" fields={[
            { name: "schoolId", label: "School (blank = whole platform)", type: "select", options: schools.map((x) => ({ value: x.id, label: x.name })) },
            { name: "startedAt", label: "Started", type: "datetime-local", required: true },
            { name: "endedAt", label: "Ended", type: "datetime-local", required: true },
            { name: "reason", label: "What happened", required: true, placeholder: "Database unreachable" },
          ]} />
          {outages.length > 0 && <ul className="space-y-1 text-sm">{outages.map(({ o, school }) => (
            <li key={o.id} className="flex flex-wrap justify-between gap-2"><span>{o.reason} <span className="muted text-xs">{school ?? "Whole platform"}</span></span><span className="muted text-xs">{when(o.startedAt)} to {when(o.endedAt)}</span></li>))}</ul>}
        </section>
      )}

      {staff && (
        <section id="payouts" className="card">
          <h2 className="h2 mb-1">Fee payouts from escrow</h2>
          <p className="muted mb-3 text-xs">A school&apos;s finance office schedules a settlement in Fees. EDUCOM releases it here. Sandbox: no money moves until the payout provider is connected.</p>
          {!payouts.length && <p className="muted text-sm">No settlements yet.</p>}
          {payouts.length > 0 && <table className="table"><thead><tr><th>School</th><th>Amount</th><th>Scheduled</th><th>Status</th><th></th></tr></thead>
            <tbody>{payouts.map(({ st, school }) => (
              <tr key={st.id}><td>{school}</td><td className="tabular-nums">{formatUGX(st.amount)}</td><td>{st.scheduledFor}</td>
                <td>{st.status === "paid" ? `Released ${when(st.paidAt)}` : "Waiting for EDUCOM"}</td>
                <td className="text-right">{st.status === "scheduled" && <RowAction action={releasePayout} hidden={{ id: st.id }} label="Release payout" className="btn btn-sm" />}</td></tr>))}</tbody></table>}
        </section>
      )}

      <section className="card">
        <h2 className="h2 mb-3">Latest activity on the platform</h2>
        <ul className="space-y-1 text-sm">{recent.map(({ a, who, school }) => (
          <li key={a.id} className="flex flex-wrap justify-between gap-2"><span><span className="font-mono text-xs">{a.action}</span> <span className="muted text-xs">{who ?? "system"}{school ? ` · ${school}` : ""}</span></span><span className="muted text-xs">{when(a.createdAt)}</span></li>))}</ul>
      </section>

      <p className="muted text-xs"><Link href="/dashboard" className="underline">Open {ctx.school.name}&apos;s school dashboard</Link></p>
    </div>
  );
}
