import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireCtx } from "@/lib/auth";
import { isSystemStaff } from "@/lib/chain-rules";
import { formatUGX } from "@/lib/money";
import { amlAlertsList, amlSettingsOf } from "@/lib/aml";
import { RULE_LABEL, type AmlRule } from "@/lib/aml-rules";
import { ActionForm, Submit } from "@/components/action-form";
import { closeAlert, runChecksNow, saveLimits } from "./actions";
import { fill } from "@/lib/i18n-dict";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Money-laundering checks") };
}
const when = (d: Date | null) => d?.toLocaleString("en-GB", { timeZone: "Africa/Kampala", dateStyle: "medium", timeStyle: "short" }) ?? "";

/** Alerts from the money-laundering rules, for EDUCOM staff to review (C-EDU-049). */
export default async function Aml() {
  const { t } = await getT();
  const ctx = await requireCtx();
  if (!isSystemStaff(ctx.user.systemRole)) redirect("/dashboard");
  const [open, closed, st] = await Promise.all([amlAlertsList("open"), amlAlertsList("closed"), amlSettingsOf()]);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><Link href="/platform" className="text-sm text-stone-500">{t("← Platform")}</Link><h1 className="h1">{t("Money-laundering checks")}</h1>
          <p className="muted">{t("EDUCOM checks fee payments and wallet top-ups every night against the rules below. An alert asks a person to look; it is not a finding. Report suspicious activity to the Financial Intelligence Authority outside EDUCOM, then record it here.")}</p></div>
        <ActionForm action={runChecksNow}><Submit className="btn-secondary">{t("Run the checks now")}</Submit></ActionForm>
      </div>
      <section className="card space-y-3">
        <h2 className="h2">{t("Open alerts (")}{open.length})</h2>
        {!open.length && <p className="muted text-sm">{t("Nothing to review.")}</p>}
        {open.map(({ a, school }) => (
          <div key={a.id} className="rounded border border-stone-200 p-3 text-sm">
            <p><strong>{t(RULE_LABEL[a.rule as AmlRule] ?? a.rule)}</strong> · {formatUGX(a.amount)} · {school ?? "several schools"}{a.phone ? fill(t(" · phone %s"), a.phone) : ""}</p>
            <p>{a.details}</p>
            <p className="muted text-xs">{t("Found")}{" "}{when(a.createdAt)} · {a.subjects.length} record{a.subjects.length === 1 ? "" : "s"}: {a.subjects.map((x) => x.slice(0, 8)).join(", ")}</p>
            <ActionForm action={closeAlert} className="mt-2 flex flex-wrap items-end gap-2">
              <input type="hidden" name="id" value={a.id} />
              <input name="note" className="input w-72 py-1 text-sm" placeholder={t("Why it's fine, or the report's reference")} aria-label={t("Note")} />
              <button name="outcome" value="cleared" className="btn-secondary btn-sm">{t("Not suspicious")}</button>
              <button name="outcome" value="reported" className="btn-secondary btn-sm">{t("Reported")}</button>
            </ActionForm>
          </div>))}
      </section>
      <section className="card space-y-2">
        <h2 className="h2">{t("Rules and limits")}</h2>
        <ul className="list-disc pl-5 text-sm">
          <li>{t("Amounts are in UGX. Money in other currencies is compared at the exchange rates under School billing.")}</li>
          <li>{RULE_LABEL.large_cash}{t(": one cash payment of")}{" "}{formatUGX(st.cashThreshold)}{" "}{t("or more.")}</li>
          <li>{RULE_LABEL.structuring}{t(": 3 or more payments from one phone within")}{" "}{st.windowDays}{" "}{t("days, each under")}{" "}{formatUGX(st.cashThreshold)}{t(", together at or over it.")}</li>
          <li>{RULE_LABEL.many_learners}{t(": one phone paying for")}{" "}{st.manyLearners}{" "}{t("or more learners in 2 or more schools within 30 days.")}</li>
          <li>{RULE_LABEL.overpay_refund}{t(": a refund asked for on an invoice paid more than it was due.")}</li>
        </ul>
        <p className="muted text-xs">{t("These limits are EDUCOM's own settings, not legal thresholds; check them with EDUCOM's compliance adviser.")}</p>
        {ctx.user.systemRole === "system_master" && (
          <ActionForm action={saveLimits} className="grid gap-2 sm:grid-cols-3">
            <div><label className="label" htmlFor="aml-cash">{t("Cash limit (UGX)")}</label><input id="aml-cash" name="cashThreshold" type="number" min={100000} defaultValue={st.cashThreshold} className="input" /></div>
            <div><label className="label" htmlFor="aml-days">{t("Days for several payments")}</label><input id="aml-days" name="windowDays" type="number" min={1} max={90} defaultValue={st.windowDays} className="input" /></div>
            <div><label className="label" htmlFor="aml-n">{t("Learners for one phone")}</label><input id="aml-n" name="manyLearners" type="number" min={2} max={100} defaultValue={st.manyLearners} className="input" /></div>
            <div className="sm:col-span-3"><Submit>{t("Save limits")}</Submit></div>
          </ActionForm>)}
      </section>
      {closed.length > 0 && <section className="card overflow-x-auto p-0"><table className="table text-sm"><thead><tr><th>{t("Alert")}</th><th>{t("Amount")}</th><th>{t("Closed")}</th><th>{t("Outcome")}</th></tr></thead>
        <tbody>{closed.map(({ a, school }) => <tr key={a.id}><td>{t(RULE_LABEL[a.rule as AmlRule] ?? a.rule)}<span className="muted block text-xs">{school ?? "several schools"}</span></td><td className="tabular-nums">{formatUGX(a.amount)}</td><td>{when(a.decidedAt)}</td>
          <td>{a.status === "reported" ? t("Reported") : t("Not suspicious")}<span className="muted block text-xs">{a.note}</span></td></tr>)}</tbody></table></section>}
    </div>
  );
}
