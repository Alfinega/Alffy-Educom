import type { Metadata } from "next";
import { desc, eq, isNull } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { isSystemStaff } from "@/lib/chain-rules";
import { DATA_KINDS, DEFAULT_REQUEST_DAYS, hoursSince, isOverdue, KIND_LABEL, type RequestState } from "@/lib/privacy-rules";
import { todayUG } from "@/lib/queries";
import { ActionForm, Submit } from "@/components/action-form";
import { QuickForm, RowAction } from "@/components/quick-form";
import { addBreach, addRequest, markBreach, savePrivacySettings, updateRequest } from "./actions";
import { fill } from "@/lib/i18n-dict";
import { getT } from "@/lib/i18n";
import { valueLabel } from "@/lib/i18n-format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Data protection") };
}
const when = (d: Date | null) => d ? d.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" }) : "";

async function records(schoolId: string | null) {
  const [requests, breaches] = await Promise.all([
    db.select().from(s.dataRequests).where(schoolId ? eq(s.dataRequests.schoolId, schoolId) : isNull(s.dataRequests.schoolId)).orderBy(desc(s.dataRequests.receivedOn)).limit(100),
    db.select().from(s.dataBreaches).where(schoolId ? eq(s.dataBreaches.schoolId, schoolId) : isNull(s.dataBreaches.schoolId)).orderBy(desc(s.dataBreaches.discoveredAt)).limit(50),
  ]);
  return { requests, breaches };
}

/** Uganda Data Protection and Privacy Act 2019: the school's data protection officer, requests about people's data, and breaches. */
export default async function Privacy() {
  const { t } = await getT();
  const ctx = await requirePage("settings.manage");
  const today = todayUG();
  const p = ctx.school.settings.privacy;
  const staff = isSystemStaff(ctx.user.systemRole);
  const scopes = [{ key: "school", label: ctx.school.name, data: await records(ctx.school.id) }, ...(staff ? [{ key: "platform", label: "EDUCOM itself (platform-wide)", data: await records(null) }] : [])];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="h1">{t("Data protection")}</h1>
        <p className="muted">{t("Records for Uganda's Data Protection and Privacy Act 2019: who answers for the school's data, what people have asked about their data, and any data breach. Deadlines and when to report are for your legal adviser to confirm.")}</p>
      </div>

      <section className="card space-y-2">
        <h2 className="h2">{t("A copy of the school's records")}</h2>
        <p className="text-sm text-stone-600">{t("One Excel file with learners, guardians, classes, staff, invoices, payments, published results and this year's attendance, for the school to keep or move. National ID numbers and medical records are left out. Only school admins can download it, and each download is logged.")}</p>
        <a className="btn-secondary btn-sm" href="/api/school/export">{t("Download all records (Excel)")}</a>
      </section>

      <section className="card space-y-3">
        <h2 className="h2">{t("Data protection officer")}</h2>
        <ActionForm action={savePrivacySettings} className="grid gap-3 sm:grid-cols-3">
          <div><label className="label">{t("Name")}</label><input name="dpoName" className="input" defaultValue={p?.dpoName ?? ""} required /></div>
          <div><label className="label">{t("Phone or email")}</label><input name="dpoContact" className="input" defaultValue={p?.dpoContact ?? ""} required /></div>
          <div><label className="label">{t("Days to answer a request")}</label><input name="requestDays" type="number" min={1} max={90} className="input" defaultValue={p?.requestDays ?? DEFAULT_REQUEST_DAYS} required /></div>
          <div><label className="label">{t("Personal-data downloads per person per day")}</label><input name="exportsPerDay" type="number" min={1} max={500} className="input" defaultValue={p?.exportsPerDay ?? 20} required /></div>
          <div><label className="label">{t("Personal records out per person or API key per hour")}</label><input name="recordsPerHour" type="number" min={100} max={100000} className="input" defaultValue={p?.recordsPerHour ?? 1000} required /></div>
          <div className="sm:col-span-3"><Submit className="btn-secondary">{t("Save")}</Submit></div>
        </ActionForm>
        {!p && <p className="text-sm text-amber-700">{t("No data protection officer is named yet.")}</p>}
      </section>

      {scopes.map(({ key, label, data }) => (
        <div key={key} className="space-y-6">
          {scopes.length > 1 && <h2 className="h2">{label}</h2>}
          <section className="card space-y-3">
            <h3 className="font-semibold">{t("Requests about people's data")}</h3>
            {!data.requests.length && <p className="muted text-sm">{t("None recorded.")}</p>}
            {data.requests.length > 0 && <table className="table text-sm"><thead><tr><th>{t("Received")}</th><th>{t("From")}</th><th>{t("Asked to")}</th><th>{t("Answer by")}</th><th>{t("Status")}</th><th /></tr></thead>
              <tbody>{data.requests.map((r) => (
                <tr key={r.id}><td>{r.receivedOn}</td><td>{r.requesterName} <span className="muted text-xs">{t(valueLabel(r.relation))}{r.aboutName ? fill(t(" · about %s"), r.aboutName) : ""}</span></td>
                  <td>{t(KIND_LABEL[r.kind])}<div className="muted text-xs">{r.details}</div></td>
                  <td className={isOverdue({ status: r.status as RequestState, dueOn: r.dueOn }, today) ? "font-semibold text-red-700" : ""}>{r.dueOn}</td>
                  <td className="capitalize">{t(valueLabel(r.status))}{r.outcome ? <div className="muted text-xs">{r.outcome}</div> : null}</td>
                  <td>{(r.status === "open" || r.status === "in_progress") && (
                    <ActionForm action={updateRequest} className="flex flex-wrap gap-1">
                      <input type="hidden" name="id" value={r.id} /><input type="hidden" name="scope" value={key} />
                      <select name="status" className="input w-auto py-1 text-xs" defaultValue={r.status}><option value="in_progress">{t("In progress")}</option><option value="completed">{t("Completed")}</option><option value="refused">{t("Refused")}</option></select>
                      <input name="outcome" placeholder={t("What was done")} className="input w-40 py-1 text-xs" />
                      <Submit className="btn-secondary btn-sm">{t("Save")}</Submit>
                    </ActionForm>)}</td></tr>))}</tbody></table>}
            <QuickForm action={addRequest} hidden={{ scope: key }} cols={3} submit={t("Record request")} fields={[
              { name: "requesterName", label: t("Who asked"), required: true }, { name: "requesterContact", label: t("Their phone or email"), required: true },
              { name: "relation", label: t("They are"), type: "select", required: true, defaultValue: "parent", options: [{ value: "self", label: t("The person themself") }, { value: "parent", label: t("A parent") }, { value: "guardian", label: t("A guardian") }, { value: "staff", label: t("Staff") }, { value: "other", label: t("Someone else") }] },
              { name: "aboutName", label: t("Whose data (if not theirs)") },
              { name: "kind", label: t("They asked to"), type: "select", required: true, defaultValue: "access", options: Object.entries(KIND_LABEL).map(([value, label]) => ({ value, label })) },
              { name: "receivedOn", label: t("Received"), type: "date", required: true, defaultValue: today },
              { name: "details", label: t("What exactly"), type: "textarea", required: true, wide: true },
            ]} />
          </section>

          <section className="card space-y-3">
            <h3 className="font-semibold">{t("Data breaches")}</h3>
            {!data.breaches.length && <p className="muted text-sm">{t("None recorded.")}</p>}
            {data.breaches.map((b) => (
              <div key={b.id} className="rounded border border-stone-200 p-3 text-sm">
                <div className="flex flex-wrap justify-between gap-2"><b>{t("Found")}{" "}{when(b.discoveredAt)}</b>{!b.closedAt && !b.reportedToRegulatorAt && <span className="text-red-700">{t("Not reported yet (")}{hoursSince(b.discoveredAt)}{" "}{t("hours since found)")}</span>}</div>
                <p>{b.summary}</p>
                <p className="muted text-xs">{b.dataKinds.join(", ") || t("Kinds of data not given")}{b.peopleAffected != null ? fill(t(" · %s people"), b.peopleAffected) : ""}{b.containment ? fill(t(" · Contained: %s"), b.containment) : ""}</p>
                <p className="muted text-xs">{t("Reported to the regulator:")}{" "}{when(b.reportedToRegulatorAt) || "no"}{" "}{t("· People told:")}{" "}{when(b.peopleNotifiedAt) || "no"}{" "}{t("· Closed:")}{" "}{when(b.closedAt) || "no"}</p>
                {!b.closedAt && <div className="mt-2 flex flex-wrap gap-1">
                  {!b.reportedToRegulatorAt && <RowAction action={markBreach} hidden={{ id: b.id, step: "reported", scope: key }} label={t("Mark reported to the regulator")} />}
                  {!b.peopleNotifiedAt && <RowAction action={markBreach} hidden={{ id: b.id, step: "notified", scope: key }} label={t("Mark people told")} />}
                  <RowAction action={markBreach} hidden={{ id: b.id, step: "closed", scope: key }} label={t("Close")} />
                </div>}
              </div>))}
            <ActionForm action={addBreach} resetOnSuccess className="grid gap-3 sm:grid-cols-3">
              <input type="hidden" name="scope" value={key} />
              <div><label className="label">{t("Found (Kampala time)")}</label><input name="discoveredAt" type="datetime-local" className="input" required /></div>
              <div><label className="label">{t("People affected (if known)")}</label><input name="peopleAffected" type="number" min={0} className="input" /></div>
              <div className="sm:col-span-3"><label className="label">{t("What happened")}</label><textarea name="summary" className="input min-h-20" required /></div>
              <div className="sm:col-span-3"><label className="label">{t("What was done to stop it")}</label><input name="containment" className="input" /></div>
              <fieldset className="sm:col-span-3 flex flex-wrap gap-3 text-sm"><legend className="label">{t("Kinds of data")}</legend>{DATA_KINDS.map((k) => <label key={k} className="flex items-center gap-1"><input type="checkbox" name="dataKinds" value={k} /> {k}</label>)}</fieldset>
              <div className="sm:col-span-3"><Submit>{t("Record breach")}</Submit></div>
            </ActionForm>
          </section>
        </div>
      ))}
    </div>
  );
}
