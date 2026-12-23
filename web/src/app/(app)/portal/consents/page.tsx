import type { Metadata } from "next";
import Link from "next/link";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { CONSENT_HELP, CONSENT_LABEL, consentChange, type ConsentField } from "@/lib/consent-rules";
import { changeConsent } from "./actions";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Consents") };
}
const FIELDS: ConsentField[] = ["enrolment", "dataPrivacy", "media", "crossBorderStorage"];

/** Parents see and change the consents they gave for each child (C-EDU-029). */
export default async function Consents() {
  const { t } = await getT();
  const ctx = await requirePage("portal");
  const kids = await db.selectDistinct({ st: s.students }).from(s.students)
    .innerJoin(s.studentGuardians, eq(s.studentGuardians.studentId, s.students.id))
    .innerJoin(s.guardians, eq(s.guardians.id, s.studentGuardians.guardianId))
    .where(and(eq(s.students.schoolId, ctx.school.id), eq(s.guardians.userId, ctx.user.id)));
  const ids = kids.map((k) => k.st.id);
  const history = ids.length ? await db.select().from(s.consentChanges).where(inArray(s.consentChanges.studentId, ids)).orderBy(desc(s.consentChanges.createdAt)).limit(100) : [];
  const reqIds = history.map((h) => h.requestId).filter((x): x is string => !!x);
  const openRequests = reqIds.length ? await db.select({ id: s.dataRequests.id, status: s.dataRequests.status }).from(s.dataRequests).where(inArray(s.dataRequests.id, reqIds)) : [];
  const reqStatus = new Map(openRequests.map((r) => [r.id, r.status]));
  const when = (d: Date) => d.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" });

  return (
    <div className="space-y-6">
      <div><Link href="/portal" className="text-sm text-stone-500">{t("← My children")}</Link>
        <h1 className="h1">{t("Consents")}</h1>
        <p className="muted">{t("What you agreed to when your child joined the school, and how to change it. Uganda's Data Protection and Privacy Act 2019 lets you withdraw consent.")}</p></div>
      {!kids.length && <div className="card muted">{t("No children are linked to your account as their parent or guardian.")}</div>}
      {kids.map(({ st }) => (
        <section key={st.id} className="card space-y-3">
          <h2 className="font-semibold">{st.firstName} {st.lastName} <span className="text-sm font-normal text-stone-500">{st.studentNo}</span></h2>
          {!st.consents ? <p className="muted text-sm">{t("No consent is on record yet. The school office records it at enrolment.")}</p> : (<>
            <ul className="space-y-3">{FIELDS.map((f) => {
              const on = !!st.consents![f];
              const how = consentChange(f, !on);
              const pending = history.find((h) => h.studentId === st.id && h.field === f && h.outcome === "request" && h.requestId && ["open", "in_progress"].includes(reqStatus.get(h.requestId) ?? ""));
              return (
                <li key={f} className="flex flex-wrap items-start justify-between gap-2 border-b border-stone-100 pb-3 last:border-0">
                  <div className="max-w-xl">
                    <div className="text-sm font-medium">{CONSENT_LABEL[f]}: <span className={on ? "text-green-700" : "text-red-700"}>{on ? "agreed" : "not agreed"}</span></div>
                    <p className="text-xs text-stone-500">{CONSENT_HELP[f]}</p>
                    {pending && <p className="text-xs text-amber-700">{t("Your request to withdraw this is with the school.")}</p>}
                  </div>
                  {how !== "office" && !pending && (
                    <form action={changeConsent}>
                      <input type="hidden" name="studentId" value={st.id} /><input type="hidden" name="field" value={f} /><input type="hidden" name="value" value={on ? "no" : "yes"} />
                      <button className="btn-secondary btn-sm">{on ? (how === "request" ? t("Ask to withdraw") : t("Withdraw")) : t("Give consent")}</button>
                    </form>
                  )}
                </li>
              );
            })}</ul>
            <p className="text-xs text-stone-500">{t("First given by")}{" "}{st.consents.givenBy} on {new Date(st.consents.givenAt).toLocaleDateString("en-GB")}.</p>
          </>)}
          {history.filter((h) => h.studentId === st.id).length > 0 && (
            <details className="text-xs"><summary className="cursor-pointer text-stone-500">{t("Changes")}</summary>
              <ul className="mt-2 space-y-1">{history.filter((h) => h.studentId === st.id).map((h) => (
                <li key={h.id}>{when(h.createdAt)}: {h.changedByName} {h.value ? "gave" : h.outcome === "request" ? t("asked to withdraw") : "withdrew"} {CONSENT_LABEL[h.field as ConsentField].toLowerCase()}</li>
              ))}</ul></details>
          )}
        </section>
      ))}
    </div>
  );
}
