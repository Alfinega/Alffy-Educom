import type { Metadata } from "next";
import Link from "next/link";
import { asc, desc, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { ROLE_LABEL, type Role } from "@/lib/rbac";
import { addableRoles } from "@/lib/add-user-rules";
import { campusesOf, departmentsOf } from "@/lib/queries";
import { ActionForm, Submit } from "@/components/action-form";
import { saveSettings, saveSchoolPrefs, saveSchoolCountry, saveTaxSettings, saveRecording, addMember, removeMember, addYear, activateYear } from "./actions";
import { brandColour, emailPrefs, methodsAccepted, METHOD_LABEL, PAYMENT_METHODS } from "@/lib/school-prefs";
import { receiptSettings } from "@/lib/receipt-rules";
import { whtSettings } from "@/lib/tax-rules";
import { recordingOffered } from "@/lib/lesson-recordings";
import { KEEP_DAYS, recordingSetting } from "@/lib/recording-rules";
import { COUNTRIES, countryOf } from "@/lib/currency";
import { moneyRecordCount } from "@/lib/school-currency";
import { ReceiptDesigner } from "./receipt-designer";
import { lscRule } from "@/lib/lsc-promotion";
import { saveLscPromotion } from "../promotion/actions";
import { RowAction } from "@/components/quick-form";
import { setChecklistHidden } from "../dashboard/setup-actions";
import { getT } from "@/lib/i18n";
const FIELD_NAME = { name: "Name", motto: "Motto", address: "Address", phone: "Phone", email: "Email" } as const;

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Settings") };
}

export default async function Settings() {
  const { t } = await getT();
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
    <div><label className="label">{t(label)}</label><input type="number" name={name} defaultValue={value} className="input" {...extra} /></div>
  );

  return (
    <div className="space-y-8">
      <h1 className="h1">{t("Settings")}</h1>
      {st.onboarding && <div className="card flex flex-wrap items-center justify-between gap-2 text-sm"><span>{t("The setup checklist is hidden from the dashboard.")}</span><RowAction action={setChecklistHidden} hidden={{}} label={t("Show it again")} /></div>}

      <ActionForm action={saveSettings} className="space-y-4">
        <section className="card grid gap-4 sm:grid-cols-2">
          <h2 className="h2 sm:col-span-2">{t("School")}</h2>
          {(["name", "motto", "address", "phone", "email"] as const).map((k) => (
            <div key={k}><label className="label">{t(FIELD_NAME[k])}</label><input name={k} defaultValue={ctx.school[k] ?? ""} className="input" required={k === "name"} /></div>
          ))}
          <div><label className="label">{t("Houses (comma separated)")}</label><input name="houses" defaultValue={st.houses.join(", ")} className="input" /></div>
        </section>
        <section className="card grid gap-4 sm:grid-cols-3">
          <h2 className="h2 sm:col-span-3">{t("Grading")}</h2>
          {num("courseworkWeight", "Coursework weight %", st.grading.courseworkWeight, { min: 0, max: 100 })}
          {num("passMark", "Pass mark", st.grading.passMark, { min: 0, max: 100 })}
          <div><label className="label">{t("Publishing")}</label>
            <select name="publishing" defaultValue={st.grading.publishing} className="input"><option value="admin_approval">{t("HOD or admin approval")}</option><option value="auto">{t("Auto-publish on submit")}</option></select></div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="lockAfterSubmit" defaultChecked={st.grading.lockAfterSubmit} />{" "}{t("Lock marks after submission")}</label>
          <div className="sm:col-span-3">
            <label className="label">{t("Grade scale: one band per line as grade, minimum mark, points, remark")}</label>
            <textarea name="scale" rows={7} className="input font-mono text-xs" defaultValue={st.grading.scale.map((b) => `${b.grade}, ${b.min}, ${b.points}, ${b.remark}`).join("\n")} />
            <p className="mt-1 text-sm"><Link href="/settings/grade-scales" className="link">{t("Grade scales by class")}</Link>{" "}<span className="text-stone-500">{st.grading.scales?.length ? st.grading.scales.map((x) => x.name).join(", ") : t("for O-Level, A-Level or Cambridge classes")}</span></p>
          </div>
        </section>
        <section className="card grid gap-4 sm:grid-cols-3">
          <h2 className="h2 sm:col-span-3">{t("Promotion rules")}</h2>
          {num("minAverage", "Minimum average", st.promotion.minAverage)}
          {num("maxFailedSubjects", "Max failed subjects", st.promotion.maxFailedSubjects, { min: 0 })}
          {num("distinctionAverage", "Distinction average", st.promotion.distinctionAverage)}
          {num("carryOverMax", "Carry-over: extra failed subjects a student may carry (0 = off)", st.promotion.carryOverMax ?? 0, { min: 0, max: 5 })}
          <div><label className="label">{t("Mode")}</label><select name="promotionMode" defaultValue={st.promotion.mode} className="input"><option value="manual">{t("Manual review")}</option><option value="automatic">{t("Automatic")}</option></select></div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="coreMustPass" defaultChecked={st.promotion.coreMustPass} />{" "}{t("Core subjects must be passed")}</label>
        </section>
        <Submit>{t("Save settings")}</Submit>
      </ActionForm>

      <ActionForm action={saveLscPromotion} className="card grid gap-4 sm:grid-cols-3">
        <h2 className="h2 sm:col-span-3">{t("Promotion on the new curriculum")}</h2>
        <p className="muted sm:col-span-3">{t("For S1 to S4 classes on the Lower Secondary Curriculum, which have no marks or pass mark. The year level is each subject's coursework and end-of-year score out of 3. Learners aren't ranked, so there are no distinctions.")}</p>
        <div className="sm:col-span-3"><label className="label">{t("Rule")}</label>
          <select name="lscRule" defaultValue={lscRule(st.promotion.lsc).rule} className="input">
            <option value="all">{t("Everyone with published scores moves up (you can hold any learner back)")}</option>
            <option value="levels">{t("Move up only when the rules below are met")}</option>
          </select></div>
        <div><label className="label">{t("Minimum average year level (0 to 3)")}</label><input type="number" name="lscMinLevel" step="0.1" min={0} max={3} defaultValue={lscRule(st.promotion.lsc).minLevel} className="input" /></div>
        <div><label className="label">{t("Most subjects at Basic (below 1.5)")}</label><input type="number" name="lscMaxBasic" min={0} max={12} defaultValue={lscRule(st.promotion.lsc).maxBasicSubjects} className="input" /></div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="lscRequireProject" defaultChecked={lscRule(st.promotion.lsc).requireProject} />{" "}{t("A scored project that year is required")}</label>
        <div className="sm:col-span-3"><Submit>{t("Save new-curriculum rules")}</Submit></div>
      </ActionForm>

      <ActionForm action={saveSchoolPrefs} className="card grid gap-4 sm:grid-cols-2">
        <h2 className="h2 sm:col-span-2">{t("Colour, emails and payments")}</h2>
        <div><label className="label" htmlFor="p-colour">{t("School colour")}</label><input id="p-colour" type="color" name="colour" defaultValue={brandColour(st)} className="h-10 w-20 rounded border border-stone-300" /><p className="mt-1 text-xs text-stone-500">{t("Used at the top of the school's emails and on report card PDFs.")}</p></div>
        <div><label className="label" htmlFor="p-from">{t("Name on emails")}</label><input id="p-from" name="fromName" defaultValue={st.communication?.fromName ?? ""} placeholder={ctx.school.name} className="input" maxLength={60} /><p className="mt-1 text-xs text-stone-500">{t("Parents see “")}{emailPrefs(ctx.school).fromName}&rdquo;.</p></div>
        <div><label className="label" htmlFor="p-reply">{t("Replies go to")}</label><input id="p-reply" type="email" name="replyTo" defaultValue={st.communication?.replyTo ?? ""} placeholder={ctx.school.email ?? "office@yourschool.ac.ug"} className="input" /><p className="mt-1 text-xs text-stone-500">{t("Blank uses the school email above.")}</p></div>
        <fieldset><legend className="label">{t("Ways the school takes fees and top-ups")}</legend>
          <div className="flex flex-wrap gap-3">{PAYMENT_METHODS.map((m) => <label key={m} className="flex items-center gap-2 text-sm"><input type="checkbox" name="methods" value={m} defaultChecked={methodsAccepted(st).includes(m)} /> {METHOD_LABEL[m]}</label>)}</div></fieldset>
        <div className="sm:col-span-2"><Submit>{t("Save colour, emails and payments")}</Submit></div>
      </ActionForm>

      <ActionForm action={saveSchoolCountry} className="card grid gap-4 sm:grid-cols-3" data-testid="country-form">
        <div className="sm:col-span-3"><h2 className="h2">{t("Country and currency")}</h2><p className="muted text-sm">{t("The school is in")}{" "}{countryOf(ctx.school.country)?.name ?? ctx.school.country}{" "}{t("and keeps its money in")}{" "}{ctx.school.currency}. {moneyRecords ? t("Money has already been recorded in this currency, so it can no longer change.") : t("This can change until the first fee item, invoice, payment, top-up, expense, payroll run or price is recorded.")}{" "}{t("Curriculum, national exams and payroll tax are Uganda's for now; outside Uganda, PAYE and NSSF are left off payslips and the school adds its own deductions.")}</p></div>
        <div><label className="label" htmlFor="s-country">{t("Country")}</label><select id="s-country" name="country" defaultValue={ctx.school.country} className="input" disabled={moneyRecords > 0}>{COUNTRIES.map((c) => <option key={c.code} value={c.code}>{t(c.name)} ({c.currency})</option>)}</select></div>
        {moneyRecords === 0 && <div className="flex items-end"><Submit className="btn-secondary">{t("Change country")}</Submit></div>}
      </ActionForm>

      {recordingOffered() && (
        <ActionForm action={saveRecording} className="card grid gap-4 sm:grid-cols-3">
          <div className="sm:col-span-3"><h2 className="h2">{t("Recorded lessons")}</h2>
            <p className="muted text-sm">{t("Teachers can record their own side of an online lesson: their camera, screen, whiteboard and voice. Learners' cameras and microphones are never connected to the recording. Only the class it was for can watch it.")}</p></div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="on" defaultChecked={recordingSetting(st.recording).on} />{" "}{t("Teachers may record lessons")}</label>
          <div><label className="label" htmlFor="r-days">{t("Delete each recording after (days)")}</label><input id="r-days" type="number" name="keepDays" min={KEEP_DAYS.min} max={KEEP_DAYS.max} defaultValue={recordingSetting(st.recording).keepDays} className="input" /></div>
          {!recordingSetting(st.recording).on && <label className="flex items-start gap-2 text-sm sm:col-span-3"><input type="checkbox" name="told" className="mt-1" />{" "}{t("Parents and teachers have been told in writing that lessons may be recorded, what is kept, for how long, and who can watch.")}</label>}
          <div className="sm:col-span-3"><Submit>{t("Save recorded lessons")}</Submit></div>
        </ActionForm>
      )}

      <ActionForm action={saveTaxSettings} className="card grid gap-4 sm:grid-cols-3">
        <div className="sm:col-span-3"><h2 className="h2">{t("Withholding tax")}</h2><p className="muted text-sm">{t("When the school withholds tax from what it pays suppliers, EDUCOM keeps that part back on each expense and lists what is owed to URA under Fees, Tax. Enter the rate and threshold that apply to the school; check them with URA or your accountant. A rate of 0 switches it off.")}</p></div>
        <div><label className="label" htmlFor="t-rate">{t("Rate (%)")}</label><input id="t-rate" type="number" name="whtRate" min={0} max={30} step="0.01" defaultValue={whtSettings({ rate: st.tax?.whtRate }).rate} className="input" /></div>
        <div><label className="label" htmlFor="t-min">{t("Only on payments of at least (")}{ctx.school.currency})</label><input id="t-min" type="number" name="whtThreshold" min={0} defaultValue={whtSettings({ threshold: st.tax?.whtThreshold }).threshold} className="input" /></div>
        <div><label className="label" htmlFor="t-tin">{t("School TIN")}</label><input id="t-tin" name="tin" inputMode="numeric" maxLength={10} defaultValue={st.tax?.tin ?? ""} className="input font-mono" placeholder={t("10 digits")} /></div>
        <div className="sm:col-span-3"><Submit>{t("Save withholding tax")}</Submit></div>
      </ActionForm>

      <ReceiptDesigner initial={receiptSettings(st.receipt)} prefix={st.receiptPrefix}
        school={{ name: ctx.school.name, motto: ctx.school.motto, address: ctx.school.address, phone: ctx.school.phone, email: ctx.school.email, colour: brandColour(st) }}
        verifyUrl={`${(process.env.BETTER_AUTH_URL || "https://educom.alfinega.com").replace(/\/$/, "").replace(/^https?:\/\//, "")}/verify`} />

      <section className="card space-y-4">
        <h2 className="h2">{t("Academic years")}</h2>
        <ul className="divide-y divide-stone-100 text-sm">
          {years.map((y) => (
            <li key={y.id} className="flex items-center justify-between py-2">
              <span>{y.name} <span className="text-stone-500">({y.startsOn} to {y.endsOn})</span></span>
              {y.isActive ? <span className="badge bg-brand-100 text-brand-700">{t("Active")}</span> : (
                <form action={activateYear}><input type="hidden" name="id" value={y.id} /><button className="btn-secondary btn-sm">{t("Make active")}</button></form>
              )}
            </li>
          ))}
        </ul>
        <ActionForm action={addYear} resetOnSuccess className="flex flex-wrap items-end gap-3">
          <div><label className="label">{t("Name")}</label><input name="name" placeholder="2027" className="input w-28" required /></div>
          <div><label className="label">{t("Starts")}</label><input type="date" name="startsOn" className="input w-auto" required /></div>
          <div><label className="label">{t("Ends")}</label><input type="date" name="endsOn" className="input w-auto" required /></div>
          <Submit className="btn-secondary">{t("Add year")}</Submit>
        </ActionForm>
        <p className="muted">{t("Only the active year can be edited. Past years stay readable.")}</p>
      </section>

      <section className="card space-y-4">
        <h2 className="h2">{t("People and roles")}</h2>
        <table className="table">
          <thead><tr><th>{t("Name")}</th><th>{t("Email")}</th><th>{t("Role")}</th><th>{t("Department")}</th><th /></tr></thead>
          <tbody>
            {members.map(({ m, u }) => (
              <tr key={m.id}>
                <td>{u.name}</td><td className="text-xs">{u.email}</td><td>{t(ROLE_LABEL[m.role])}{m.attributes.finance && <span className="badge ml-1">{t("Finance")}</span>}</td><td>{m.department ?? "–"}</td>
                <td>{m.userId !== ctx.user.id && <form action={removeMember}><input type="hidden" name="id" value={m.id} /><button className="text-xs text-red-600">{t("Remove")}</button></form>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <ActionForm action={addMember} resetOnSuccess className="grid gap-3 sm:grid-cols-3">
          <div><label className="label">{t("Name")}</label><input name="name" className="input" required /></div>
          <div><label className="label">{t("Email")}</label><input name="email" type="email" className="input" required /></div>
          <div><label className="label">{t("Role")}</label><select name="role" className="input">{roleChoices.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
          <div><label className="label">{t("Department")}</label><input name="department" className="input" list="dept-list" placeholder={t("Sciences, Finance…")} /><datalist id="dept-list">{departments.map((d) => <option key={d.id} value={d.name} />)}</datalist></div>
          {campuses.length > 1 && <div><label className="label">{t("Campus (staff only)")}</label><select name="campusId" className="input"><option value="">{t("Every campus")}</option>{campuses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>}
          <div><label className="label">{t("Temporary password (blank = generate one)")}</label><input name="password" type="text" minLength={12} className="input" autoComplete="off" /></div>
          <label className="flex items-center gap-2 self-end text-sm"><input type="checkbox" name="finance" />{" "}{t("Finance access (bursar or finance officer)")}</label>
          <div className="sm:col-span-3"><Submit>{t("Add person")}</Submit></div>
        </ActionForm>
        <p className="muted">{t("Existing EDUCOM accounts are linked by email, so one person can hold roles at several schools. Custom role editor and MFA come in a later slice.")}</p>
      </section>
    </div>
  );
}
