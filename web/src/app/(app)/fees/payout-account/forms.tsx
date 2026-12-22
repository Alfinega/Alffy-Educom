"use client";
import { useState } from "react";
import { ActionForm, Submit } from "@/components/action-form";
import { askPayoutAccount, cancelAskedAccount } from "./actions";

export function AskAccount() {
  const [method, setMethod] = useState("bank");
  return (
    <ActionForm action={askPayoutAccount} resetOnSuccess className="grid gap-3 sm:grid-cols-2">
      <div><label className="label" htmlFor="pa-m">Paid to</label><select id="pa-m" name="method" value={method} onChange={(e) => setMethod(e.target.value)} className="input">
        <option value="bank">Bank account</option><option value="mtn_momo">MTN MoMo number</option><option value="airtel_money">Airtel Money number</option></select></div>
      <div><label className="label" htmlFor="pa-name">Name on the account</label><input id="pa-name" name="accountName" className="input" maxLength={120} /></div>
      {method === "bank" && <div><label className="label" htmlFor="pa-bank">Bank</label><input id="pa-bank" name="bankName" className="input" maxLength={80} /></div>}
      {method === "bank" && <div><label className="label" htmlFor="pa-br">Branch (optional)</label><input id="pa-br" name="branch" className="input" maxLength={80} /></div>}
      <div><label className="label" htmlFor="pa-no">{method === "bank" ? "Account number" : "Mobile money number"}</label><input id="pa-no" name="accountNumber" className="input font-mono" inputMode="numeric" autoComplete="off" /></div>
      <div><label className="label" htmlFor="pa-reg">School registration or licence number</label><input id="pa-reg" name="registrationNo" className="input" maxLength={60} /></div>
      <div><label className="label" htmlFor="pa-tin">School TIN (optional)</label><input id="pa-tin" name="tin" className="input font-mono" inputMode="numeric" maxLength={10} /></div>
      <div className="sm:col-span-2"><Submit>Send to EDUCOM for checking</Submit></div>
    </ActionForm>
  );
}

export function CancelAsked({ id }: { id: string }) {
  return <ActionForm action={cancelAskedAccount}><input type="hidden" name="id" value={id} /><Submit className="btn-secondary btn-sm">Cancel this request</Submit></ActionForm>;
}
