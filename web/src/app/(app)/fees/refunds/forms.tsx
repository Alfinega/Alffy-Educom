"use client";
import { ActionForm, Submit } from "@/components/action-form";
import { answerRefund, askRefund, refundPaid } from "./actions";

export function AskRefund({ paymentId, left, cur = "UGX" }: { paymentId: string; left: number; cur?: string }) {
  return (
    <ActionForm action={askRefund} className="grid gap-2 sm:grid-cols-4">
      <input type="hidden" name="paymentId" value={paymentId} />
      <div><label className="label" htmlFor={`ra-${paymentId}`}>Amount ({cur})</label><input id={`ra-${paymentId}`} type="number" name="amount" min={1} max={left} defaultValue={left} className="input" /></div>
      <div><label className="label" htmlFor={`rm-${paymentId}`}>Pay back by</label><select id={`rm-${paymentId}`} name="payoutMethod" className="input"><option value="cash">Cash</option><option value="bank">Bank</option><option value="mtn_momo">MTN MoMo</option><option value="airtel_money">Airtel Money</option></select></div>
      <div className="sm:col-span-2"><label className="label" htmlFor={`rr-${paymentId}`}>Reason</label><input id={`rr-${paymentId}`} name="reason" className="input" placeholder="Paid twice, learner left, overpaid…" /></div>
      <div className="sm:col-span-4"><Submit className="btn-secondary">Ask for refund</Submit></div>
    </ActionForm>
  );
}

export function DecideRefund({ id }: { id: string }) {
  return (
    <ActionForm action={answerRefund} className="flex flex-wrap items-center gap-1">
      <input type="hidden" name="id" value={id} />
      <input name="reason" placeholder="Reason if turning down" className="input w-44 py-1 text-xs" aria-label="Reason" />
      <Submit name="decision" value="approved" className="btn btn-sm">Approve</Submit>
      <Submit name="decision" value="rejected" className="btn-secondary btn-sm">Turn down</Submit>
    </ActionForm>
  );
}

export function MarkPaid({ id }: { id: string }) {
  return (
    <ActionForm action={refundPaid} className="flex flex-wrap items-center gap-1">
      <input type="hidden" name="id" value={id} />
      <input name="payoutRef" placeholder="Slip or transaction no." className="input w-40 py-1 text-xs" aria-label="Payout reference" />
      <Submit className="btn btn-sm">Mark paid</Submit>
    </ActionForm>
  );
}
