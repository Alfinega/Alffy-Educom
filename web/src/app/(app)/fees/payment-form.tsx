"use client";
import { useState } from "react";
import { ActionForm, Submit } from "@/components/action-form";
import { takePayment } from "./actions";
import { useT } from "@/lib/i18n-client";

const LABEL: Record<string, string> = { mtn_momo: "MTN MoMo", airtel_money: "Airtel Money", cash: "Cash", bank: "Bank deposit" };

export function PaymentForm({ invoiceId, balance, methods }: { invoiceId: string; balance: number; methods: string[] }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [method, setMethod] = useState(methods[0] ?? "cash");
  if (!open) return <button className="btn-secondary btn-sm" onClick={() => setOpen(true)}>{t("Pay")}</button>;
  return (
    <ActionForm action={takePayment} className="flex flex-wrap items-center gap-1">
      <input type="hidden" name="invoiceId" value={invoiceId} />
      <input name="amount" type="number" min={1} max={balance} defaultValue={balance} className="input w-28 py-1 text-xs" aria-label={t("Amount")} />
      <select name="method" value={method} onChange={(e) => setMethod(e.target.value)} className="input w-auto py-1 text-xs" aria-label={t("Method")}>
        {methods.map((m) => <option key={m} value={m}>{LABEL[m] ?? m}</option>)}
      </select>
      {(method === "mtn_momo" || method === "airtel_money") && <input name="payerPhone" placeholder={t("07XX XXXXXX")} className="input w-32 py-1 text-xs" aria-label={t("Payer phone")} required />}
      {method === "bank" && <input name="providerRef" placeholder={t("Bank slip no.")} className="input w-28 py-1 text-xs" required />}
      <Submit className="btn btn-sm">{t("Go")}</Submit>
    </ActionForm>
  );
}
