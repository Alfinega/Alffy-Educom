"use client";
import { ActionForm, Submit } from "@/components/action-form";
import { addExpense, voidExpense } from "./actions";
import { useT } from "@/lib/i18n-client";

export function ExpenseForm({ categories, campuses, today, wht, cur = "UGX", taxBody = "URA" }: { categories: readonly string[]; campuses: { id: string; name: string }[]; today: string; wht: { rate: number; threshold: number } | null; cur?: string; taxBody?: string }) {
  const t = useT();
  return (
    <ActionForm action={addExpense} resetOnSuccess className="card grid gap-3 sm:grid-cols-3">
      <div><label className="label" htmlFor="e-date">{t("Date paid")}</label><input id="e-date" type="date" name="spentOn" max={today} defaultValue={today} className="input" /></div>
      <div><label className="label" htmlFor="e-cat">{t("Category")}</label><input id="e-cat" name="category" list="e-cats" className="input" /><datalist id="e-cats">{categories.map((c) => <option key={c} value={c} />)}</datalist></div>
      <div><label className="label" htmlFor="e-amt">{t("Amount (")}{cur})</label><input id="e-amt" type="number" name="amount" min={1} className="input" /></div>
      <div className="sm:col-span-2"><label className="label" htmlFor="e-desc">{t("What it was for")}</label><input id="e-desc" name="description" className="input" /></div>
      <div><label className="label" htmlFor="e-to">{t("Paid to")}</label><input id="e-to" name="paidTo" className="input" /></div>
      <div><label className="label" htmlFor="e-how">{t("How")}</label><select id="e-how" name="method" className="input"><option value="cash">{t("Cash")}</option><option value="bank">{t("Bank")}</option><option value="mtn_momo">MTN MoMo</option><option value="airtel_money">Airtel Money</option></select></div>
      <div><label className="label" htmlFor="e-ref">{t("Reference (optional)")}</label><input id="e-ref" name="reference" className="input" placeholder={t("Receipt or cheque no.")} /></div>
      {campuses.length > 1 ? <div><label className="label" htmlFor="e-campus">{t("Campus")}</label><select id="e-campus" name="campusId" className="input"><option value="">{t("Whole school")}</option>{campuses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div> : <div />}
      {wht && <label className="flex items-start gap-2 text-sm sm:col-span-3"><input type="checkbox" name="whtExempt" className="mt-1" /> <span>{t("The supplier has a withholding tax exemption. Otherwise")}{" "}{wht.rate}{t("% is kept back for")}{" "}{taxBody}{" "}{t("on payments of")}{" "}{cur} {wht.threshold.toLocaleString("en-GB")}{" "}{t("or more.")}</span></label>}
      <div className="sm:col-span-3"><Submit>{t("Record expense")}</Submit></div>
    </ActionForm>
  );
}

export function VoidExpense({ id }: { id: string }) {
  const t = useT();
  return (
    <ActionForm action={voidExpense} className="flex items-center gap-1">
      <input type="hidden" name="id" value={id} />
      <input name="reason" placeholder={t("Why void?")} className="input w-32 py-1 text-xs" aria-label={t("Reason")} />
      <Submit className="btn-secondary btn-sm">{t("Void")}</Submit>
    </ActionForm>
  );
}
