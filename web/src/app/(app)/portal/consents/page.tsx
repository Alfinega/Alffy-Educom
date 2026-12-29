import type { Metadata } from "next";
import Link from "next/link";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { CONSENT_LABEL, consentChange, toConfirm, type ConsentField } from "@/lib/consent-rules";
import { consentForm, recordsOf, statesOf } from "@/lib/consents";
import { ActionForm, Submit } from "@/components/action-form";
import { ConsentPicks, ConsentSummary } from "@/components/consent-questions";
import { fill } from "@/lib/i18n-dict";
import { changeConsent, confirmConsents } from "./actions";
import { getLoc, getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Consents") };
}

/** Parents answer the consent questions for each child, confirm what the school wrote down, and change an answer later (C-EDU-029, C-EDU-133). */
export default async function Consents() {
  const { t } = await getT();
  const loc = await getLoc();
  const ctx = await requirePage("portal");
  const kids = await db.selectDistinct({ st: s.students }).from(s.students)
    .innerJoin(s.studentGuardians, eq(s.studentGuardians.studentId, s.students.id))
    .innerJoin(s.guardians, eq(s.guardians.id, s.studentGuardians.guardianId))
    .where(and(eq(s.students.schoolId, ctx.school.id), eq(s.guardians.userId, ctx.user.id)));
  const ids = kids.map((k) => k.st.id);
  const records = await recordsOf(ids);
  const history = ids.length ? await db.select().from(s.consentChanges).where(inArray(s.consentChanges.studentId, ids)).orderBy(desc(s.consentChanges.createdAt)).limit(100) : [];
  const reqIds = history.map((h) => h.requestId).filter((x): x is string => !!x);
  const openRequests = reqIds.length ? await db.select({ id: s.dataRequests.id, status: s.dataRequests.status }).from(s.dataRequests).where(inArray(s.dataRequests.id, reqIds)) : [];
  const reqStatus = new Map(openRequests.map((r) => [r.id, r.status]));
  const when = (d: Date) => d.toLocaleString(loc, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" });
  const form = consentForm(t, ctx.school);

  return (
    <div className="space-y-6">
      <div><Link href="/portal" className="text-sm text-stone-500">{t("← My children")}</Link>
        <h1 className="h1">{t("Consents")}</h1>
        <p className="muted">{t("Answer for each child here. Your answers are kept with your name and the date, and you can change them at any time. Uganda's Data Protection and Privacy Act 2019 gives you this right.")}</p></div>
      {!kids.length && <div className="card muted">{t("No children are linked to your account as their parent or guardian.")}</div>}
      {kids.length > 0 && <ConsentSummary form={form} />}
      {kids.map(({ st }) => {
        const states = statesOf(st, records.get(st.id)), ask = toConfirm(states), mine = history.filter((h) => h.studentId === st.id);
        const settled = states.filter((x) => !ask.includes(x.field));
        return (
          <section key={st.id} className="card space-y-4" data-testid="child-consents">
            <h2 className="font-semibold">{st.firstName} {st.lastName} <span className="text-sm font-normal text-stone-500">{st.studentNo}</span></h2>
            {ask.length > 0 && (
              <div className="space-y-3 rounded-lg border border-amber-300 p-3">
                <p className="text-sm font-medium">{states.some((x) => x.status === "unconfirmed") ? t("The school wrote down some answers for you. Choose your own answer to each question to confirm or correct them.") : t("Please answer these questions.")}</p>
                <ActionForm action={confirmConsents} className="space-y-3">
                  <input type="hidden" name="studentId" value={st.id} />
                  <ConsentPicks form={form} idPrefix={st.id} fields={ask} recorded={Object.fromEntries(states.filter((x) => x.status === "unconfirmed").map((x) => [x.field, x.value]))} />
                  <p className="text-xs text-stone-500">{fill(t("Saving records these as the answers of %s, given now."), ctx.user.name)}</p>
                  <Submit>{t("Save my answers")}</Submit>
                </ActionForm>
              </div>
            )}
            {settled.length > 0 && (
              <ul className="space-y-3">{settled.map((x) => {
                const how = consentChange(x.field, !x.value);
                const pending = mine.find((h) => h.field === x.field && h.outcome === "request" && h.requestId && ["open", "in_progress"].includes(reqStatus.get(h.requestId) ?? ""));
                const yes = x.status === "disputed" ? false : !!x.value;
                return (
                  <li key={x.field} className="flex flex-wrap items-start justify-between gap-2 border-b border-stone-100 pb-3 last:border-0">
                    <div className="max-w-xl">
                      <div className="text-sm font-medium">{t(CONSENT_LABEL[x.field])}: <span className={yes ? "text-green-700" : "text-red-700"}>{yes ? t("Yes") : t("No")}</span></div>
                      {x.at && <p className="text-xs text-stone-500">{fill(t("Answered by %s on %s"), x.by ?? "", when(x.at))}</p>}
                      {pending ? <p className="text-xs text-amber-700">{t("Your request is with the school.")}</p>
                        : x.status === "disputed" && <p className="text-xs text-amber-700">{t("The school's record still says yes. Ask the school office about it.")}</p>}
                    </div>
                    {how !== "office" && !pending && x.status !== "disputed" && (
                      <form action={changeConsent}>
                        <input type="hidden" name="studentId" value={st.id} /><input type="hidden" name="field" value={x.field} /><input type="hidden" name="value" value={x.value ? "no" : "yes"} />
                        <button className="btn-secondary btn-sm">{x.value ? (how === "request" ? t("Ask to withdraw") : t("Change to no")) : t("Change to yes")}</button>
                      </form>
                    )}
                  </li>
                );
              })}</ul>
            )}
            {mine.length > 0 && (
              <details className="text-xs"><summary className="cursor-pointer text-stone-500">{t("Changes")}</summary>
                <ul className="mt-2 space-y-1">{mine.map((h) => (
                  <li key={h.id}>{when(h.createdAt)}: {fill(t(h.value ? "%s gave: %s" : h.outcome === "request" ? "%s asked to withdraw: %s" : "%s withdrew: %s"), h.changedByName, t(CONSENT_LABEL[h.field as ConsentField]))}</li>
                ))}</ul></details>
            )}
          </section>
        );
      })}
    </div>
  );
}
