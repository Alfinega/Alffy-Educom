"use client";
import { useState } from "react";
import { ActionForm, Submit } from "@/components/action-form";
import { askPayoutAccount, cancelAskedAccount } from "./actions";
import { useT } from "@/lib/i18n-client";

export function AskAccount() {
  const t = useT();
  const [method, setMethod] = useState("bank");
  return (
    <ActionForm action={askPayoutAccount} resetOnSuccess className="grid gap-3 sm:grid-cols-2">
      <div><label className="label" htmlFor="pa-m">{t("Paid to")}</label><select id="pa-m" name="method" value={method} onChange={(e) => setMethod(e.target.value)} className="input">
        <option value="bank">{t("Bank account")}</option><option value="mtn_momo">{t("MTN MoMo number")}</option><option value="airtel_money">{t("Airtel Money number")}</option></select></div>
      <div><label className="label" htmlFor="pa-name">{t("Name on the account")}</label><input id="pa-name" name="accountName" className="input" maxLength={120} /></div>
      {method === "bank" && <div><label className="label" htmlFor="pa-bank">{t("Bank")}</label><input id="pa-bank" name="bankName" className="input" maxLength={80} /></div>}
      {method === "bank" && <div><label className="label" htmlFor="pa-br">{t("Branch (optional)")}</label><input id="pa-br" name="branch" className="input" maxLength={80} /></div>}
      <div><label className="label" htmlFor="pa-no">{method === "bank" ? t("Account number") : t("Mobile money number")}</label><input id="pa-no" name="accountNumber" className="input font-mono" inputMode="numeric" autoComplete="off" /></div>
      <div><label className="label" htmlFor="pa-reg">{t("School registration or licence number")}</label><input id="pa-reg" name="registrationNo" className="input" maxLength={60} /></div>
      <div><label className="label" htmlFor="pa-tin">{t("School TIN (optional)")}</label><input id="pa-tin" name="tin" className="input font-mono" inputMode="numeric" maxLength={10} /></div>
      <div className="sm:col-span-2"><Submit>{t("Send to EDUCOM for checking")}</Submit></div>
    </ActionForm>
  );
}

export function CancelAsked({ id }: { id: string }) {
  const t = useT();
  return <ActionForm action={cancelAskedAccount}><input type="hidden" name="id" value={id} /><Submit className="btn-secondary btn-sm">{t("Cancel this request")}</Submit></ActionForm>;
}
