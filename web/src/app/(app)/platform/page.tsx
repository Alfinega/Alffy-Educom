import type { Metadata } from "next";
import { COUNTRIES } from "@/lib/currency";
import { KeyAdmin } from "@/components/chat-keys";
import Link from "next/link";
import { redirect } from "next/navigation";
import { and, count, desc, eq, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requireCtx } from "@/lib/auth";
import { waitingFor } from "@/lib/approvals";
import { isSystemStaff, OPERATOR_FUNCTIONS, SYSTEM_ROLE_LABEL } from "@/lib/chain-rules";
import { formatUGX, moneyByCurrency } from "@/lib/money";
import { ROLE_LABEL, type Role } from "@/lib/rbac";
import { RowAction } from "@/components/quick-form";
import { Stat, WaitingCard } from "@/components/waiting";
import { switchSchool } from "@/app/login/actions";
import { addOutage, decidePayoutAccount, onboardSchool, releasePayout, saveClearance } from "./actions";
import { ActionForm, Submit } from "@/components/action-form";
import { clearanceRows } from "@/lib/payouts";
import { payoutBlocker, PAYOUT_METHOD_LABEL, type PayoutMethod } from "@/lib/payout-rules";
import { QuickForm } from "@/components/quick-form";
import { defaultFirstYear, STAGES } from "@/lib/onboarding-plan";
import { fill } from "@/lib/i18n-dict";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Platform console") };
}
const when = (d: Date | null) => d ? d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" }) : "";

/** EDUCOM's own dashboard: System Masters, System Admins and System Operators (levels 1–3). */
export default async function Platform() {
  const { t } = await getT();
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
    db.select({ st: s.settlements, school: s.schools.name, cur: s.schools.currency }).from(s.settlements).innerJoin(s.schools, eq(s.schools.id, s.settlements.schoolId))
      .orderBy(desc(s.settlements.createdAt)).limit(20),
    db.select({ a: s.auditLogs, who: s.users.name, school: s.schools.name }).from(s.auditLogs).leftJoin(s.users, eq(s.users.id, s.auditLogs.userId)).leftJoin(s.schools, eq(s.schools.id, s.auditLogs.schoolId))
      .orderBy(desc(s.auditLogs.createdAt)).limit(15),
  ]);
  const [accounts, clearances] = staff ? await Promise.all([
    db.select({ a: s.payoutAccounts, school: s.schools.name, asker: s.users.name }).from(s.payoutAccounts).innerJoin(s.schools, eq(s.schools.id, s.payoutAccounts.schoolId))
      .leftJoin(s.users, eq(s.users.id, s.payoutAccounts.requestedBy)).where(sql`${s.payoutAccounts.status} in ('pending','verified')`).orderBy(s.payoutAccounts.createdAt),
    clearanceRows(),
  ]) : [[], []];
  const checkedFor = new Map(accounts.filter((r) => r.a.status === "verified").map((r) => [r.a.schoolId, r.a]));
  const toCheck = accounts.filter((r) => r.a.status === "pending");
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
        <h1 className="h1">{t("EDUCOM platform")}</h1>
        <p className="muted">{t(SYSTEM_ROLE_LABEL[role])}{fn ? ` · ${fn.label}` : ""}. {fn ? fn.duty : staff ? t("You act above every school. Each step that needs a second person is listed under Waiting for you.") : ""}</p>
        {role === "system_operator" && <p className="muted mt-1 text-sm">{t("System Operators see the platform read-only and can read the audit log. Approvals stay with System Admins and System Masters.")}</p>}
      </div>
      {role === "system_master" && <details className="card"><summary className="cursor-pointer font-semibold">{t("Platform chat key")}</summary>
        <p className="muted my-2 text-sm">{t("Each school's safeguarding key is also locked to this key, so EDUCOM support can open a chat inside an approved support sign-in, logged message by message. Only System Masters hold copies. Keep at least two.")}</p>
        <KeyAdmin scope="platform" /></details>}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label={t("Schools")} value={schools.length} />
        <Stat label={t("Accounts")} value={users.n} />
        <Stat label={t("Active students")} value={schools.reduce((a, x) => a + Number(x.students), 0)} />
        <Stat label={t("Switched off now")} value={kills.n} href={staff ? "/switches" : undefined} />
        <Stat label={t("Open safeguarding cases")} value={cases.n} hint={t("Handled inside each school")} />
        <Stat label={t("Marketplace disputes")} value={disputes.n} />
        <Stat label={t("Payouts waiting")} value={moneyByCurrency(due.map((p) => ({ amount: p.st.amount, currency: p.cur })))} hint={fill(t("%s to release"), due.length)} />
        <Stat label={t("Audit log")} value="Open" href="/audit" />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {staff && <WaitingCard items={waiting} />}
        <section className="card">
          <h2 className="h2 mb-3">{t("The chain of authority")}</h2>
          <table className="table text-sm"><thead><tr><th>{t("Level")}</th><th>{t("Role")}</th><th>{t("Scope")}</th><th>{t("Who")}</th></tr></thead>
            <tbody>{chain.map((c) => <tr key={c.level}><td>{c.level}</td><td className="font-medium">{c.label}</td><td>{c.scope}</td><td>{c.people}</td></tr>)}</tbody></table>
          <p className="muted mt-2 text-xs">{t("Parents sit beside the chain: their access follows the link to their child. Nobody can act on an account at their own level or above.")}</p>
        </section>
      </div>

      <section className="card">
        <h2 className="h2 mb-3">{t("Schools")}</h2>
        <table className="table"><thead><tr><th>{t("School")}</th><th>{t("Region")}</th><th>{t("Students")}</th><th>{t("Staff")}</th><th></th></tr></thead>
          <tbody>{schools.map((x) => (
            <tr key={x.id}>
              <td><b>{x.name}</b> <span className="muted text-xs">{x.code}</span>{x.frozen && <span className="badge ml-2">{t("Frozen")}</span>}</td>
              <td>{x.country}</td><td className="tabular-nums">{x.students}</td><td className="tabular-nums">{x.staff}</td>
              <td className="text-right">{x.id === ctx.school.id ? <span className="muted text-xs">{t("Open now")}</span> : (
                <form action={switchSchool}><input type="hidden" name="schoolId" value={x.id} /><button className="btn-secondary btn-sm">{t("Open")}</button></form>)}</td>
            </tr>))}</tbody></table>
      </section>

      {staff && (
        <section id="add-school" className="space-y-2">
          <QuickForm action={onboardSchool} title={t("Add a school")} cols={3} submit={t("Set up school")} fields={[
            { name: "name", label: t("School name"), required: true, placeholder: "Light High School Seguku" },
            { name: "code", label: t("Code (blank = from the name)"), placeholder: "LHS-001" },
            { name: "country", label: t("Country (sets the currency)"), type: "select", defaultValue: "UG", options: COUNTRIES.map((c) => ({ value: c.code, label: `${c.name} (${c.currency})` })) },
            { name: "district", label: t("District"), placeholder: "Wakiso" },
            { name: "address", label: t("Address") }, { name: "phone", label: t("School phone"), type: "tel" }, { name: "email", label: t("School email"), type: "email" },
            ...STAGES.map((x) => ({ name: `stage_${x.value}`, label: x.label, type: "checkbox" as const, defaultValue: x.value === "lower_secondary" ? 1 : undefined })),
            { name: "yearName", label: t("First academic year"), required: true, defaultValue: String(nextYear) },
            { name: "yearStarts", label: t("Year starts"), type: "date", required: true, defaultValue: `${nextYear}-02-01` },
            { name: "yearEnds", label: t("Year ends"), type: "date", required: true, defaultValue: `${nextYear}-12-03` },
            { name: "adminName", label: t("First admin's name"), required: true },
            { name: "adminEmail", label: t("First admin's email"), type: "email", required: true },
            { name: "adminPhone", label: t("First admin's phone"), type: "tel" },
          ]} />
          <p className="muted text-xs">{t("Uganda first: the currency follows the country you pick, and the academic set-up is Uganda's (three terms with three-week holidays, edit the dates in Settings), one class stream \"A\" per level on a main campus, starter departments and subjects. The admin adds staff, students and more campuses.")}</p>
        </section>
      )}

      {staff && (
        <section id="outages" className="card space-y-3">
          <h2 className="h2">{t("Outages and exam time")}</h2>
          <p className="muted text-xs">{t("Record an outage once it is over. Every student whose e-exam it interrupted gets the lost minutes back, and attempts the system submitted during it are reopened with their saved answers. Times are Kampala time.")}</p>
          <QuickForm action={addOutage} cols={4} submit={t("Record outage")} fields={[
            { name: "schoolId", label: t("School (blank = whole platform)"), type: "select", options: schools.map((x) => ({ value: x.id, label: x.name })) },
            { name: "startedAt", label: t("Started"), type: "datetime-local", required: true },
            { name: "endedAt", label: t("Ended"), type: "datetime-local", required: true },
            { name: "reason", label: t("What happened"), required: true, placeholder: t("Database unreachable") },
          ]} />
          {outages.length > 0 && <ul className="space-y-1 text-sm">{outages.map(({ o, school }) => (
            <li key={o.id} className="flex flex-wrap justify-between gap-2"><span>{o.reason} <span className="muted text-xs">{school ?? t("Whole platform")}</span></span><span className="muted text-xs">{when(o.startedAt)} to {when(o.endedAt)}</span></li>))}</ul>}
        </section>
      )}

      {staff && (
        <section id="payouts" className="card">
          <h2 className="h2 mb-1">{t("Fee payouts from escrow")}</h2>
          <p className="muted mb-3 text-xs">{t("A school's finance office schedules a settlement in Fees. EDUCOM releases it here. Sandbox: no money moves until the payout provider is connected.")}</p>
          {!payouts.length && <p className="muted text-sm">{t("No settlements yet.")}</p>}
          {payouts.length > 0 && <table className="table"><thead><tr><th>{t("School")}</th><th>{t("Amount")}</th><th>{t("Scheduled")}</th><th>{t("Status")}</th><th></th></tr></thead>
            <tbody>{payouts.map(({ st, school, cur }) => (
              <tr key={st.id}><td>{school}</td><td className="tabular-nums">{formatUGX(st.amount, cur)}</td><td>{st.scheduledFor}</td>
                <td>{st.status === "paid" ? fill(t("Released %s"), when(st.paidAt)) : (payoutBlocker(checkedFor.get(st.schoolId) ?? null, new Date()) ?? t("Waiting for EDUCOM"))}</td>
                <td className="text-right">{st.status === "scheduled" && !payoutBlocker(checkedFor.get(st.schoolId) ?? null, new Date()) && <RowAction action={releasePayout} hidden={{ id: st.id }} label={t("Release payout")} className="btn btn-sm" />}</td></tr>))}</tbody></table>}
        </section>
      )}

      {staff && (
        <section id="payout-accounts" className="card space-y-3">
          <h2 className="h2">{t("Payout accounts to check")}</h2>
          <p className="muted text-xs">{t("Before approving, confirm the account with the school yourself, on a phone number or email you find in the school's registration, not one given with the request. Check the registration number and that the name on the account is the school's. A changed account can be used 48 hours after approval; the school's admins are told when one is asked for.")}</p>
          {!toCheck.length && <p className="muted text-sm">{t("Nothing to check.")}</p>}
          {toCheck.map(({ a, school, asker }) => (
            <div key={a.id} className="rounded border border-stone-200 p-3 text-sm">
              <p><strong>{school}</strong>: {t(PAYOUT_METHOD_LABEL[a.method as PayoutMethod])}, {a.accountName}{a.bankName ? `, ${a.bankName}${a.branch ? ` (${a.branch})` : ""}` : ""}, <span className="font-mono">{a.accountNumber}</span></p>
              <p className="muted text-xs">{t("Asked by")}{" "}{asker ?? "someone removed"} {when(a.createdAt)}{" "}{t("· registration")}{" "}{a.registrationNo ?? "not given"}{a.tin ? fill(t(" · TIN %s"), a.tin) : ""}{checkedFor.get(a.schoolId) ? t(" · replaces the account in use") : t(" · the school's first account")}</p>
              <ActionForm action={decidePayoutAccount} className="mt-2 grid gap-2 sm:grid-cols-3">
                <input type="hidden" name="id" value={a.id} />
                <div><label className="label">{t("Registration number you checked")}</label><input name="registrationNo" defaultValue={a.registrationNo ?? ""} className="input py-1 text-sm" /></div>
                <div><label className="label">{t("TIN you checked")}</label><input name="tin" defaultValue={a.tin ?? ""} className="input py-1 text-sm" /></div>
                <label className="flex items-center gap-2 text-xs"><input type="checkbox" name="nameMatches" />{" "}{t("The name on the account is the school's")}</label>
                <div className="sm:col-span-2"><label className="label">{t("How you confirmed it with the school")}</label><input name="howConfirmed" className="input py-1 text-sm" placeholder={t("e.g. called the head teacher on the registered number")} /></div>
                <div><label className="label">{t("Reason, if turning it down")}</label><input name="reason" className="input py-1 text-sm" /></div>
                <div className="flex gap-2 sm:col-span-3"><button name="decision" value="verify" className="btn btn-sm">{t("Approve account")}</button><button name="decision" value="reject" className="btn-secondary btn-sm">{t("Turn down")}</button></div>
              </ActionForm>
            </div>))}
        </section>
      )}

      {staff && (
        <section id="clearance" className="card space-y-3">
          <h2 className="h2">{t("Payment clearance by country")}</h2>
          <p className="text-sm"><Link className="underline" href="/platform/aml">{t("Money-laundering checks")}</Link></p>
          <p className="text-sm"><Link className="underline" href="/platform/security">{t("Sign-in security: blocked networks and alerts")}</Link></p>
          <p className="text-sm"><Link className="underline" href="/platform/safety">{t("Safety net: school penalties, legal holds, break-glass account")}</Link></p>
          <p className="text-sm"><Link className="underline" href="/platform/providers">{t("Approved providers")}</Link></p>
          <p className="text-sm"><Link className="underline" href="/platform/government">{t("Government requests for data")}</Link></p>
          <p className="muted text-xs">{t("Collecting and holding school money needs a licence or a licensed partner in each country. Real mobile money only works for schools in a country marked cleared; elsewhere payments stay in sandbox mode and staff confirm them.")}</p>
          <table className="table text-sm"><thead><tr><th>{t("Country")}</th><th>{t("Cleared")}</th><th>{t("Route and reference")}</th><th>{t("Since")}</th></tr></thead>
            <tbody>{clearances.map((c) => <tr key={c.country}><td>{c.country}</td><td>{c.paymentsCleared ? t("Yes") : "No"}</td><td>{[c.route, c.reference].filter(Boolean).join(" · ") || "–"}{c.note ? <span className="muted block text-xs">{c.note}</span> : null}</td><td>{c.clearedOn ?? "–"}</td></tr>)}
              {!clearances.length && <tr><td colSpan={4} className="py-4 text-center text-stone-500">{t("No country is cleared yet, so every school is in sandbox mode for payments.")}</td></tr>}</tbody></table>
          {role === "system_master" && (
            <ActionForm action={saveClearance} className="grid gap-2 sm:grid-cols-3">
              <div><label className="label">{t("Country code")}</label><input name="country" defaultValue="UG" maxLength={2} className="input py-1 text-sm uppercase" /></div>
              <div><label className="label">{t("Route (licence or partner)")}</label><input name="route" maxLength={120} className="input py-1 text-sm" /></div>
              <div><label className="label">{t("Licence or agreement reference")}</label><input name="reference" maxLength={120} className="input py-1 text-sm" /></div>
              <div><label className="label">{t("Cleared on")}</label><input name="clearedOn" type="date" className="input py-1 text-sm" /></div>
              <div className="sm:col-span-2"><label className="label">{t("Note")}</label><input name="note" maxLength={300} className="input py-1 text-sm" /></div>
              <label className="flex items-center gap-2 text-sm sm:col-span-3"><input type="checkbox" name="paymentsCleared" />{" "}{t("Cleared for collecting and holding school money")}</label>
              <div className="sm:col-span-3"><Submit>{t("Save clearance")}</Submit></div>
            </ActionForm>)}
        </section>
      )}

      <section className="card">
        <h2 className="h2 mb-3">{t("Latest activity on the platform")}</h2>
        <ul className="space-y-1 text-sm">{recent.map(({ a, who, school }) => (
          <li key={a.id} className="flex flex-wrap justify-between gap-2"><span><span className="font-mono text-xs">{a.action}</span> <span className="muted text-xs">{who ?? "system"}{school ? ` · ${school}` : ""}</span></span><span className="muted text-xs">{when(a.createdAt)}</span></li>))}</ul>
      </section>

      <p className="muted text-xs"><Link href="/dashboard" className="underline">{t("Open")}{" "}{ctx.school.name}{t("'s school dashboard")}</Link></p>
    </div>
  );
}
