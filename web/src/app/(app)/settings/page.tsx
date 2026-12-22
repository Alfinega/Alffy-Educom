import type { Metadata } from "next";
import { asc, desc, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { ROLE_LABEL, type Role } from "@/lib/rbac";
import { addableRoles } from "@/lib/add-user-rules";
import { campusesOf, departmentsOf } from "@/lib/queries";
import { ActionForm, Submit } from "@/components/action-form";
import { saveSettings, saveSchoolPrefs, saveSchoolCountry, saveTaxSettings, addMember, removeMember, addYear, activateYear } from "./actions";
import { brandColour, emailPrefs, methodsAccepted, METHOD_LABEL, PAYMENT_METHODS } from "@/lib/school-prefs";
import { receiptSettings } from "@/lib/receipt-rules";
import { whtSettings } from "@/lib/tax-rules";
import { COUNTRIES, countryOf } from "@/lib/currency";
import { moneyRecordCount } from "@/lib/school-currency";
import { ReceiptDesigner } from "./receipt-designer";
import { lscRule } from "@/lib/lsc-promotion";
import { saveLscPromotion } from "../promotion/actions";
import { RowAction } from "@/components/quick-form";
import { setChecklistHidden } from "../dashboard/setup-actions";

export const metadata: Metadata = { title: "Settings" };

export default async function Settings() {
  const ctx = await requirePage("settings.manage");
  const moneyRecords = await moneyRecordCount(ctx.school.id);
  const st = ctx.school.settings;
  const [members, years, campuses, departments] = await Promise.all([
    db.select({ m: s.memberships, u: s.users }).from(s.memberships).innerJoin(s.users, eq(s.users.id, s.memberships.userId))
      .where(eq(s.memberships.schoolId, ctx.school.id)).orderBy(asc(s.memberships.role), asc(s.users.name)),
    db.select().from(s.academicYears).where(eq(s.academicYears.schoolId, ctx.school.id)).orderBy(desc(s.academicYears.startsOn)),
    campusesOf(ctx.school.id),
    departmentsOf(ctx.school.id),
  ]);
  const addable = new Set<string>([...addableRoles({ systemRole: ctx.user.systemRole, memberships: ctx.memberships }), "parent"]);
  const roleChoices = (Object.entries(ROLE_LABEL) as [Role, string][]).filter(([k]) => addable.has(k));
  const num = (name: string, label: string, value: number, extra: Record<string, number> = {}) => (
    <div><label className="label">{label}</label><input type="number" name={name} defaultValue={value} className="input" {...extra} /></div>
  );

  return (
    <div className="space-y-8">
      <h1 className="h1">Settings</h1>
      {st.onboarding && <div className="card flex flex-wrap items-center justify-between gap-2 text-sm"><span>The setup checklist is hidden from the dashboard.</span><RowAction action={setChecklistHidden} hidden={{}} label="Show it again" /></div>}

      <ActionForm action={saveSettings} className="space-y-4">
        <section className="card grid gap-4 sm:grid-cols-2">
          <h2 className="h2 sm:col-span-2">School</h2>
          {(["name", "motto", "address", "phone", "email"] as const).map((k) => (
            <div key={k}><label className="label capitalize">{k}</label><input name={k} defaultValue={ctx.school[k] ?? ""} className="input" required={k === "name"} /></div>
          ))}
          <div><label className="label">Houses (comma separated)</label><input name="houses" defaultValue={st.houses.join(", ")} className="input" /></div>
        </section>
        <section className="card grid gap-4 sm:grid-cols-3">
          <h2 className="h2 sm:col-span-3">Grading</h2>
          {num("courseworkWeight", "Coursework weight %", st.grading.courseworkWeight, { min: 0, max: 100 })}
          {num("passMark", "Pass mark", st.grading.passMark, { min: 0, max: 100 })}
          <div><label className="label">Publishing</label>
            <select name="publishing" defaultValue={st.grading.publishing} className="input"><option value="admin_approval">HOD or admin approval</option><option value="auto">Auto-publish on submit</option></select></div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="lockAfterSubmit" defaultChecked={st.grading.lockAfterSubmit} /> Lock marks after submission</label>
          <div className="sm:col-span-3">
            <label className="label">Grade scale: one band per line as grade, minimum mark, points, remark</label>
            <textarea name="scale" rows={7} className="input font-mono text-xs" defaultValue={st.grading.scale.map((b) => `${b.grade}, ${b.min}, ${b.points}, ${b.remark}`).join("\n")} />
          </div>
        </section>
        <section className="card grid gap-4 sm:grid-cols-3">
          <h2 className="h2 sm:col-span-3">Promotion rules</h2>
          {num("minAverage", "Minimum average", st.promotion.minAverage)}
          {num("maxFailedSubjects", "Max failed subjects", st.promotion.maxFailedSubjects, { min: 0 })}
          {num("distinctionAverage", "Distinction average", st.promotion.distinctionAverage)}
          {num("carryOverMax", "Carry-over: extra failed subjects a student may carry (0 = off)", st.promotion.carryOverMax ?? 0, { min: 0, max: 5 })}
          <div><label className="label">Mode</label><select name="promotionMode" defaultValue={st.promotion.mode} className="input"><option value="manual">Manual review</option><option value="automatic">Automatic</option></select></div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="coreMustPass" defaultChecked={st.promotion.coreMustPass} /> Core subjects must be passed</label>
        </section>
        <Submit>Save settings</Submit>
      </ActionForm>

      <ActionForm action={saveLscPromotion} className="card grid gap-4 sm:grid-cols-3">
        <h2 className="h2 sm:col-span-3">Promotion on the new curriculum</h2>
        <p className="muted sm:col-span-3">For S1 to S4 classes on the Lower Secondary Curriculum, which have no marks or pass mark. The year level is each subject&apos;s coursework and end-of-year score out of 3. Learners aren&apos;t ranked, so there are no distinctions.</p>
        <div className="sm:col-span-3"><label className="label">Rule</label>
          <select name="lscRule" defaultValue={lscRule(st.promotion.lsc).rule} className="input">
            <option value="all">Everyone with published scores moves up (you can hold any learner back)</option>
            <option value="levels">Move up only when the rules below are met</option>
          </select></div>
        <div><label className="label">Minimum average year level (0 to 3)</label><input type="number" name="lscMinLevel" step="0.1" min={0} max={3} defaultValue={lscRule(st.promotion.lsc).minLevel} className="input" /></div>
        <div><label className="label">Most subjects at Basic (below 1.5)</label><input type="number" name="lscMaxBasic" min={0} max={12} defaultValue={lscRule(st.promotion.lsc).maxBasicSubjects} className="input" /></div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="lscRequireProject" defaultChecked={lscRule(st.promotion.lsc).requireProject} /> A scored project that year is required</label>
        <div className="sm:col-span-3"><Submit>Save new-curriculum rules</Submit></div>
      </ActionForm>

      <ActionForm action={saveSchoolPrefs} className="card grid gap-4 sm:grid-cols-2">
        <h2 className="h2 sm:col-span-2">Colour, emails and payments</h2>
        <div><label className="label" htmlFor="p-colour">School colour</label><input id="p-colour" type="color" name="colour" defaultValue={brandColour(st)} className="h-10 w-20 rounded border border-stone-300" /><p className="mt-1 text-xs text-stone-500">Used at the top of the school&apos;s emails and on report card PDFs.</p></div>
        <div><label className="label" htmlFor="p-from">Name on emails</label><input id="p-from" name="fromName" defaultValue={st.communication?.fromName ?? ""} placeholder={ctx.school.name} className="input" maxLength={60} /><p className="mt-1 text-xs text-stone-500">Parents see &ldquo;{emailPrefs(ctx.school).fromName}&rdquo;.</p></div>
        <div><label className="label" htmlFor="p-reply">Replies go to</label><input id="p-reply" type="email" name="replyTo" defaultValue={st.communication?.replyTo ?? ""} placeholder={ctx.school.email ?? "office@yourschool.ac.ug"} className="input" /><p className="mt-1 text-xs text-stone-500">Blank uses the school email above.</p></div>
        <fieldset><legend className="label">Ways the school takes fees and top-ups</legend>
          <div className="flex flex-wrap gap-3">{PAYMENT_METHODS.map((m) => <label key={m} className="flex items-center gap-2 text-sm"><input type="checkbox" name="methods" value={m} defaultChecked={methodsAccepted(st).includes(m)} /> {METHOD_LABEL[m]}</label>)}</div></fieldset>
        <div className="sm:col-span-2"><Submit>Save colour, emails and payments</Submit></div>
      </ActionForm>

      <ActionForm action={saveSchoolCountry} className="card grid gap-4 sm:grid-cols-3" data-testid="country-form">
        <div className="sm:col-span-3"><h2 className="h2">Country and currency</h2><p className="muted text-sm">The school is in {countryOf(ctx.school.country)?.name ?? ctx.school.country} and keeps its money in {ctx.school.currency}. {moneyRecords ? "Money has already been recorded in this currency, so it can no longer change." : "This can change until the first fee item, invoice, payment, top-up, expense, payroll run or price is recorded."} Curriculum, national exams and payroll tax are Uganda&apos;s for now; outside Uganda, PAYE and NSSF are left off payslips and the school adds its own deductions.</p></div>
        <div><label className="label" htmlFor="s-country">Country</label><select id="s-country" name="country" defaultValue={ctx.school.country} className="input" disabled={moneyRecords > 0}>{COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name} ({c.currency})</option>)}</select></div>
        {moneyRecords === 0 && <div className="flex items-end"><Submit className="btn-secondary">Change country</Submit></div>}
      </ActionForm>

      <ActionForm action={saveTaxSettings} className="card grid gap-4 sm:grid-cols-3">
        <div className="sm:col-span-3"><h2 className="h2">Withholding tax</h2><p className="muted text-sm">When the school withholds tax from what it pays suppliers, EDUCOM keeps that part back on each expense and lists what is owed to URA under Fees, Tax. Enter the rate and threshold that apply to the school; check them with URA or your accountant. A rate of 0 switches it off.</p></div>
        <div><label className="label" htmlFor="t-rate">Rate (%)</label><input id="t-rate" type="number" name="whtRate" min={0} max={30} step="0.01" defaultValue={whtSettings({ rate: st.tax?.whtRate }).rate} className="input" /></div>
        <div><label className="label" htmlFor="t-min">Only on payments of at least ({ctx.school.currency})</label><input id="t-min" type="number" name="whtThreshold" min={0} defaultValue={whtSettings({ threshold: st.tax?.whtThreshold }).threshold} className="input" /></div>
        <div><label className="label" htmlFor="t-tin">School TIN</label><input id="t-tin" name="tin" inputMode="numeric" maxLength={10} defaultValue={st.tax?.tin ?? ""} className="input font-mono" placeholder="10 digits" /></div>
        <div className="sm:col-span-3"><Submit>Save withholding tax</Submit></div>
      </ActionForm>

      <ReceiptDesigner initial={receiptSettings(st.receipt)} prefix={st.receiptPrefix}
        school={{ name: ctx.school.name, motto: ctx.school.motto, address: ctx.school.address, phone: ctx.school.phone, email: ctx.school.email, colour: brandColour(st) }}
        verifyUrl={`${(process.env.BETTER_AUTH_URL || "https://educom.alfinega.com").replace(/\/$/, "").replace(/^https?:\/\//, "")}/verify`} />

      <section className="card space-y-4">
        <h2 className="h2">Academic years</h2>
        <ul className="divide-y divide-stone-100 text-sm">
          {years.map((y) => (
            <li key={y.id} className="flex items-center justify-between py-2">
              <span>{y.name} <span className="text-stone-500">({y.startsOn} to {y.endsOn})</span></span>
              {y.isActive ? <span className="badge bg-brand-100 text-brand-700">Active</span> : (
                <form action={activateYear}><input type="hidden" name="id" value={y.id} /><button className="btn-secondary btn-sm">Make active</button></form>
              )}
            </li>
          ))}
        </ul>
        <ActionForm action={addYear} resetOnSuccess className="flex flex-wrap items-end gap-3">
          <div><label className="label">Name</label><input name="name" placeholder="2027" className="input w-28" required /></div>
          <div><label className="label">Starts</label><input type="date" name="startsOn" className="input w-auto" required /></div>
          <div><label className="label">Ends</label><input type="date" name="endsOn" className="input w-auto" required /></div>
          <Submit className="btn-secondary">Add year</Submit>
        </ActionForm>
        <p className="muted">Only the active year can be edited. Past years stay readable.</p>
      </section>

      <section className="card space-y-4">
        <h2 className="h2">People and roles</h2>
        <table className="table">
          <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Department</th><th /></tr></thead>
          <tbody>
            {members.map(({ m, u }) => (
              <tr key={m.id}>
                <td>{u.name}</td><td className="text-xs">{u.email}</td><td>{ROLE_LABEL[m.role]}{m.attributes.finance && <span className="badge ml-1">Finance</span>}</td><td>{m.department ?? "–"}</td>
                <td>{m.userId !== ctx.user.id && <form action={removeMember}><input type="hidden" name="id" value={m.id} /><button className="text-xs text-red-600">Remove</button></form>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <ActionForm action={addMember} resetOnSuccess className="grid gap-3 sm:grid-cols-3">
          <div><label className="label">Name</label><input name="name" className="input" required /></div>
          <div><label className="label">Email</label><input name="email" type="email" className="input" required /></div>
          <div><label className="label">Role</label><select name="role" className="input">{roleChoices.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
          <div><label className="label">Department</label><input name="department" className="input" list="dept-list" placeholder="Sciences, Finance…" /><datalist id="dept-list">{departments.map((d) => <option key={d.id} value={d.name} />)}</datalist></div>
          {campuses.length > 1 && <div><label className="label">Campus (staff only)</label><select name="campusId" className="input"><option value="">Every campus</option>{campuses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>}
          <div><label className="label">Temporary password (blank = generate one)</label><input name="password" type="text" minLength={12} className="input" autoComplete="off" /></div>
          <label className="flex items-center gap-2 self-end text-sm"><input type="checkbox" name="finance" /> Finance access (bursar or finance officer)</label>
          <div className="sm:col-span-3"><Submit>Add person</Submit></div>
        </ActionForm>
        <p className="muted">Existing EDUCOM accounts are linked by email, so one person can hold roles at several schools. Custom role editor and MFA come in a later slice.</p>
      </section>
    </div>
  );
}
