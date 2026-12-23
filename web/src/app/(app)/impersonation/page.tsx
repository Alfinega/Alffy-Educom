import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { alias } from "drizzle-orm/pg-core";
import { desc, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requireCtx } from "@/lib/auth";
import { sweepImpersonations } from "@/lib/impersonation";
import { approvalProblem, canRequest, effectiveStatus, MAX_MINUTES, MIN_MINUTES } from "@/lib/impersonation-rules";
import { ActionForm, FormFieldError, Submit } from "@/components/action-form";
import { RowAction } from "@/components/quick-form";
import { cancelImpersonation, decideImpersonation, requestImpersonation, startImpersonation, terminateImpersonation } from "./actions";
import { fill } from "@/lib/i18n-dict";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Support sign-in") };
}
const when = (d: Date | null) => d ? d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" }) : "—";
const LABEL: Record<string, string> = { pending: "Waiting for approval", approved: "Approved, not started", rejected: "Rejected", cancelled: "Cancelled", active: "Running now", ended: "Ended", expired: "Lapsed" };

export default async function SupportSignIn() {
  const { t } = await getT();
  const ctx = await requireCtx();
  if (!canRequest(ctx.user.systemRole) || ctx.impersonation) redirect("/denied");
  await sweepImpersonations();
  const requester = alias(s.users, "requester"), target = alias(s.users, "target"), decider = alias(s.users, "decider");
  const rows = await db.select({ r: s.impersonations, requester: requester.name, requesterRole: requester.systemRole, target: target.name, targetEmail: target.email, decider: decider.name, school: s.schools.name })
    .from(s.impersonations)
    .innerJoin(requester, eq(requester.id, s.impersonations.requestedBy))
    .innerJoin(target, eq(target.id, s.impersonations.targetUserId))
    .leftJoin(decider, eq(decider.id, s.impersonations.decidedBy))
    .innerJoin(s.schools, eq(s.schools.id, s.impersonations.schoolId))
    .orderBy(desc(s.impersonations.createdAt)).limit(100);
  const open = rows.filter((x) => ["pending", "approved", "active"].includes(effectiveStatus(x.r)));
  const me = ctx.user;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="h1">{t("Support sign-in")}</h1>
        <p className="muted">{t("Sign in as a user to see exactly what they see, including their chats. It needs a written reason, a time limit and a second approver, and one of the two of you must be a System Master. Everything done in the session is logged under your name, a red banner shows the whole time, and passwords, passkeys, two-step sign-in, sessions, email and API keys can't be changed. The user is told afterwards unless you record a legal hold or child-safety case.")}</p>
      </div>

      {!me.mfaOn && <p className="card bg-amber-50 text-sm">{t("Turn on two-step sign-in under My account before you can use this.")}</p>}

      <section className="card space-y-3">
        <h2 className="font-semibold">{t("Open requests")}</h2>
        {!open.length && <p className="muted text-sm">{t("None.")}</p>}
        {open.map(({ r, requester, requesterRole, target, targetEmail, decider, school }) => {
          const st = effectiveStatus(r);
          const mine = r.requestedBy === me.id;
          const canApprove = st === "pending" && !mine && !approvalProblem(me, { id: r.requestedBy, systemRole: requesterRole });
          return (
            <div key={r.id} className={`space-y-2 rounded-lg p-3 text-sm ${st === "active" ? "bg-red-50" : "bg-stone-50"}`} data-testid="imp-request">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div><b>{target}</b> <span className="muted">({targetEmail}, {school})</span> · {r.minutes} min <span className="badge ml-1">{LABEL[st]}</span>{r.silentReason && <span className="badge ml-1">{t("User not told:")}{" "}{r.silentReason}</span>}</div>
                <div className="muted text-xs">{t("Asked by")}{" "}{requester} {when(r.createdAt)}{decider && fill(t(" · approved by %s"), decider)}{st === "active" && fill(t(" · ends %s"), when(r.endsAt))}</div>
              </div>
              <p>{r.reason}</p>
              <div className="flex flex-wrap gap-2">
                {canApprove && (
                  <ActionForm action={decideImpersonation} className="flex flex-wrap items-center gap-2">
                    <input type="hidden" name="id" value={r.id} />
                    <input name="note" className="input w-56 py-1" placeholder={t("Note (optional)")} aria-label={t("Note")} />
                    <Submit className="btn btn-sm" name="decision" value="approve">{t("Approve")}</Submit>
                    <Submit className="btn-secondary btn-sm" name="decision" value="reject">{t("Reject")}</Submit>
                  </ActionForm>
                )}
                {st === "pending" && !mine && !canApprove && <span className="muted text-xs">{t("A System Master must approve this one.")}</span>}
                {st === "approved" && mine && me.mfaOn && <RowAction action={startImpersonation} hidden={{ id: r.id }} label={fill(t("Sign in as %s for %s min"), target, r.minutes)} className="btn btn-sm bg-red-600 hover:bg-red-700" />}
                {(st === "pending" || st === "approved") && mine && <RowAction action={cancelImpersonation} hidden={{ id: r.id }} label={t("Cancel")} />}
                {st === "active" && <RowAction action={terminateImpersonation} hidden={{ id: r.id }} label={t("End this session now")} className="btn btn-sm bg-red-600 hover:bg-red-700" />}
              </div>
            </div>
          );
        })}
      </section>

      {me.mfaOn && (
        <ActionForm action={requestImpersonation} resetOnSuccess className="card space-y-3">
          <>
            <h2 className="font-semibold">{t("Ask to sign in as someone")}</h2>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2"><label className="label" htmlFor="email">{t("Their email")}</label><input id="email" name="email" type="email" className="input" required /><FormFieldError name="email" /></div>
              <div><label className="label" htmlFor="minutes">{t("Minutes (")}{MIN_MINUTES} to {MAX_MINUTES})</label><input id="minutes" name="minutes" type="number" min={MIN_MINUTES} max={MAX_MINUTES} defaultValue={30} className="input" required /><FormFieldError name="minutes" /></div>
            </div>
            <div><label className="label" htmlFor="reason">{t("Reason (the user will see this)")}</label><textarea id="reason" name="reason" className="input min-h-20" required minLength={15} /><FormFieldError name="reason" /></div>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="silent" />{" "}{t("Don't tell the user (legal hold or child-safety case)")}</label>
              <div className="sm:col-span-2"><input name="silentReason" className="input" placeholder={t("Case or legal hold reference")} aria-label={t("Case or legal hold reference")} /><FormFieldError name="silentReason" /></div>
            </div>
            <Submit>{t("Send for approval")}</Submit>
          </>
        </ActionForm>
      )}

      <section className="card overflow-x-auto">
        <h2 className="mb-2 font-semibold">{t("History")}</h2>
        <table className="table"><thead><tr><th>{t("Who")}</th><th>{t("Asked by")}</th><th>{t("Approved by")}</th><th>{t("Status")}</th><th>{t("Ran")}</th><th>{t("User told")}</th></tr></thead>
          <tbody>{rows.map(({ r, requester, target, decider }) => (
            <tr key={r.id}><td>{target}</td><td>{requester}</td><td>{decider ?? "—"}</td><td>{LABEL[effectiveStatus(r)]}{r.endReason ? ` (${r.endReason.replaceAll("_", " ")})` : ""}</td>
              <td className="text-xs">{r.startedAt ? `${when(r.startedAt)} to ${when(r.endedAt ?? r.endsAt)}` : "—"}</td><td className="text-xs">{r.silentReason ? t("No (case)") : when(r.userNotifiedAt)}</td></tr>
          ))}</tbody></table>
      </section>
    </div>
  );
}
