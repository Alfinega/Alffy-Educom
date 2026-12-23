import type { Metadata } from "next";
import Link from "next/link";
import { inArray } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { erasuresOf } from "@/lib/safety-net";
import { QuickForm, RowAction } from "@/components/quick-form";
import { approveRecoveryAction, askRecovery, cancelRecoveryAction } from "./actions";
import { getT } from "@/lib/i18n";
import { getLoc } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Erasures") };
}
const day = (d: Date | null, loc = "en-GB") => d?.toLocaleDateString(loc, { day: "numeric", month: "short", year: "numeric" }) ?? "";
const STATUS: Record<string, string> = { scheduled: "Wiped on", recovery_requested: "Recovery asked for, wiped on", held: "Waiting on a legal hold", erased: "Wiped" };

/** Students being erased (C-EDU-055): hidden at once, wiped after 30 days, recoverable before that with two admins. */
export default async function Erasures() {
  const { t } = await getT();
  const loc = await getLoc();
  const ctx = await requirePage("students.private");
  const rows = await erasuresOf(ctx.school.id);
  const ids = [...new Set(rows.flatMap((r) => [r.e.requestedBy, r.e.recoveryRequestedBy].filter((x): x is string => !!x)))];
  const names = new Map((ids.length ? await db.select({ id: s.users.id, name: s.users.name }).from(s.users).where(inArray(s.users.id, ids)) : []).map((u) => [u.id, u.name]));
  return (
    <div className="space-y-6">
      <div><Link href="/students" className="text-sm text-stone-500">{t("← Students")}</Link><h1 className="h1">{t("Erasures")}</h1>
        <p className="muted">{t("When a student's personal data is erased (for example after a deletion request), they are hidden and can't sign in straight away, and their personal details are wiped 30 days later. Fees, payments and marks stay, under \"Erased student\", because schools must keep their accounts. Within the 30 days, one admin can ask to recover the record and a second admin approves it.")}</p></div>
      {!rows.length && <p className="card muted">{t("No erasures.")}</p>}
      {rows.map(({ e, st }) => (
        <div key={e.id} className="card space-y-2 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p><b>{st.firstName} {st.lastName}</b> · {st.admissionNo}</p>
            <span className="badge">{STATUS[e.status] ? t(STATUS[e.status]) : e.status}{e.status === "scheduled" || e.status === "recovery_requested" ? ` ${day(e.eraseAfter, loc)}` : e.status === "erased" ? ` ${day(e.doneAt, loc)}` : ""}</span>
          </div>
          <p className="muted">{t("Asked for by")}{" "}{names.get(e.requestedBy) ?? "an admin"} on {day(e.createdAt)}: {e.reason}</p>
          {e.status === "scheduled" && <QuickForm action={askRecovery} hidden={{ id: e.id }} submit={t("Ask to recover")} fields={[{ name: "reason", label: t("Why recover this record?") }]} />}
          {e.status === "recovery_requested" && (
            <div className="space-y-2">
              <p>{names.get(e.recoveryRequestedBy ?? "") ?? t("An admin")}{" "}{t("asked to recover it:")}{" "}{e.recoveryReason}</p>
              <div className="flex gap-2">
                {e.recoveryRequestedBy !== ctx.user.id ? <RowAction action={approveRecoveryAction} hidden={{ id: e.id }} label={t("Approve recovery")} className="btn btn-sm" /> : <span className="muted text-xs">{t("Another admin must approve.")}</span>}
                <RowAction action={cancelRecoveryAction} hidden={{ id: e.id }} label={t("Withdraw the request")} />
              </div>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
