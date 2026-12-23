import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { desc } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requireCtx } from "@/lib/auth";
import { isSystemStaff } from "@/lib/chain-rules";
import { GOV_FIELDS, type GovField } from "@/lib/integrations-rules";
import { releaseOpen } from "@/lib/integrations";
import { ActionForm, Submit } from "@/components/action-form";
import { decideRequest, logRequest } from "./actions";
import { fill } from "@/lib/i18n-dict";
import { getT } from "@/lib/i18n";
import { valueLabel } from "@/lib/i18n-format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Government requests") };
}
const when = (d: Date | null) => d?.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" }) ?? "";

/** The government access channel (C-EDU-057): every request is logged with its legal basis, decided by a second person, and released as a file. */
export default async function Government() {
  const { t } = await getT();
  const ctx = await requireCtx();
  if (!isSystemStaff(ctx.user.systemRole)) redirect("/dashboard");
  const [list, schools] = await Promise.all([
    db.select().from(s.governmentRequests).orderBy(desc(s.governmentRequests.createdAt)).limit(100),
    db.select({ id: s.schools.id, name: s.schools.name }).from(s.schools).orderBy(s.schools.name),
  ]);
  const sname = new Map(schools.map((x) => [x.id, x.name]));
  const staffIds = [...new Set(list.flatMap((r) => [r.receivedBy, r.decidedBy].filter((x): x is string => !!x)))];
  const people = staffIds.length ? new Map((await db.query.users.findMany({ where: (u, { inArray }) => inArray(u.id, staffIds), columns: { id: true, name: true } })).map((u) => [u.id, u.name])) : new Map<string, string>();
  return (
    <div className="space-y-6">
      <div><Link href="/platform" className="text-sm text-stone-500">{t("← Platform")}</Link><h1 className="h1">{t("Government requests for data")}</h1>
        <p className="muted">{t("Log every request from a ministry, regulator, police or court. A second staff member decides; records about named students need a System Master. Counts never show groups under 5. The school is told unless a court order forbids it. Approved files can be downloaded for 7 days, and every download is logged.")}</p></div>
      {list.map((r) => (
        <div key={r.id} className="card space-y-2 text-sm" data-testid="gov">
          <div className="flex flex-wrap justify-between gap-2"><b>{r.agency}{" "}{t("· ref.")}{" "}{r.reference}</b><span className="badge">{t(valueLabel(r.status))}</span></div>
          <p>{r.kind === "statistics" ? t("Counts of students by school, class and gender") : fill(t("Records at %s: %s"), sname.get(r.schoolId!) ?? "a school", r.fields.map((f) => GOV_FIELDS[f as GovField] ?? f).join(", "))}</p>
          <p className="text-xs">{t("Officer")}{" "}{r.officer} ({r.officerEmail}{t(") · legal basis:")}{" "}{r.legalBasis}{r.tellSchool ? "" : fill(t(" · school not told: %s"), r.gagReason)}</p>
          <p className="text-xs text-stone-500">{t("Logged by")}{" "}{people.get(r.receivedBy) ?? "staff"} {when(r.createdAt)}{r.decidedBy ? ` · ${r.status === "refused" ? "refused" : "approved"} by ${people.get(r.decidedBy) ?? "staff"} ${when(r.decidedAt)}: ${r.decisionNote}` : ""}{r.releasedAt ? fill(t(" · first downloaded %s"), when(r.releasedAt)) : ""}</p>
          {r.status === "received" && r.receivedBy !== ctx.user.id && (
            <div className="flex flex-wrap gap-2">
              <ActionForm action={decideRequest} className="flex gap-1"><input type="hidden" name="id" value={r.id} /><input type="hidden" name="approve" value="1" /><input name="note" aria-label={t("Why approved")} placeholder={t("Why it's lawful")} className="input py-1 text-xs" /><Submit className="btn btn-sm">{t("Approve")}</Submit></ActionForm>
              <ActionForm action={decideRequest} className="flex gap-1"><input type="hidden" name="id" value={r.id} /><input type="hidden" name="approve" value="0" /><input name="note" aria-label={t("Why refused")} placeholder={t("Why it's refused")} className="input py-1 text-xs" /><Submit className="btn-secondary btn-sm">{t("Refuse")}</Submit></ActionForm>
            </div>
          )}
          {r.status === "received" && r.receivedBy === ctx.user.id && <p className="text-xs text-stone-500">{t("Waiting for another staff member to decide.")}</p>}
          {releaseOpen(r) && <a className="btn-secondary btn-sm inline-block" href={`/api/platform/government/${r.id}`}>{t("Download the file")}</a>}
        </div>
      ))}
      <ActionForm action={logRequest} resetOnSuccess className="card space-y-2 text-sm">
        <h2 className="font-semibold">{t("Log a request")}</h2>
        <div className="grid gap-2 sm:grid-cols-2">
          <input name="agency" aria-label={t("Agency")} placeholder={t("Agency (e.g. Ministry of Education and Sports)")} className="input" required />
          <input name="reference" aria-label={t("Their reference")} placeholder={t("Their reference")} className="input" required />
          <input name="officer" aria-label={t("Officer")} placeholder={t("Officer's name")} className="input" required />
          <input name="officerEmail" aria-label={t("Officer's email")} placeholder={t("Officer's official email")} className="input" required />
        </div>
        <textarea name="legalBasis" aria-label={t("Legal basis")} placeholder={t("The law, regulation or court order it relies on")} className="input" required />
        <div className="flex flex-wrap gap-4">
          <label className="flex items-center gap-1"><input type="radio" name="kind" value="statistics" defaultChecked />{" "}{t("Counts only (no names)")}</label>
          <label className="flex items-center gap-1"><input type="radio" name="kind" value="records" />{" "}{t("One school's student records")}</label>
        </div>
        <select name="schoolId" aria-label={t("School")} className="input"><option value="">{t("School (for records)")}</option>{schools.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
        <div className="flex flex-wrap gap-3">{Object.entries(GOV_FIELDS).map(([k, v]) => <label key={k} className="flex items-center gap-1 text-xs"><input type="checkbox" name="fields" value={k} />{v}</label>)}</div>
        <label className="flex items-center gap-2 text-xs"><input type="checkbox" name="gag" value="1" />{" "}{t("A court order forbids telling the school")}</label>
        <input name="gagReason" aria-label={t("Which court order")} placeholder={t("Which court order (only if the box above is ticked)")} className="input" />
        <Submit>{t("Log request")}</Submit>
      </ActionForm>
    </div>
  );
}
