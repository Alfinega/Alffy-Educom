import type { Metadata } from "next";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { members } from "@/lib/people";
import { loadItem, type ModKind } from "@/lib/moderation-queue";
import { ActionForm, Submit } from "@/components/action-form";
import { bulkModerate, decide } from "./actions";
import { fill } from "@/lib/i18n-dict";
import { getT } from "@/lib/i18n";
import { valueLabel } from "@/lib/i18n-format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Moderation queue") };
}
const when = (d: Date) => d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" });
const NOUN: Record<string, string> = { post: "Post", comment: "Comment", listing: "Listing" };

/** Reports and appeals on the community feed and marketplace, for the people who moderate them (C-EDU-056). */
export default async function Moderation() {
  const { t } = await getT();
  const ctx = await requirePage("feed.manage", "market.manage");
  const kinds = [...(ctx.perms.has("feed.manage") ? ["post", "comment"] : []), ...(ctx.perms.has("market.manage") ? ["listing"] : [])];
  const [reports, appeals] = await Promise.all([
    db.select().from(s.contentReports).where(and(eq(s.contentReports.schoolId, ctx.school.id), isNull(s.contentReports.resolvedAt), inArray(s.contentReports.kind, kinds))).orderBy(desc(s.contentReports.createdAt)).limit(300),
    db.select().from(s.moderationAppeals).where(and(eq(s.moderationAppeals.schoolId, ctx.school.id), eq(s.moderationAppeals.status, "open"), inArray(s.moderationAppeals.kind, kinds))).orderBy(s.moderationAppeals.createdAt),
  ]);
  // One row per reported item, newest report first.
  const groups = new Map<string, { kind: ModKind; id: string; reasons: { reason: string; by: string; at: Date }[] }>();
  for (const r of reports) {
    const k = `${t(valueLabel(r.kind))}:${r.targetId}`;
    if (!groups.has(k)) groups.set(k, { kind: r.kind as ModKind, id: r.targetId, reasons: [] });
    groups.get(k)!.reasons.push({ reason: r.reason, by: r.reporterId, at: r.createdAt });
  }
  const items = new Map<string, Awaited<ReturnType<typeof loadItem>>>((await Promise.all([...groups.values(), ...appeals.map((a) => ({ kind: a.kind as ModKind, id: a.targetId }))]
    .map(async (g) => [`${t(valueLabel(g.kind))}:${g.id}`, await loadItem(ctx.school.id, g.kind, g.id)] as const))));
  const people = await members(ctx.school.id, [...new Set([...reports.map((r) => r.reporterId), ...appeals.map((a) => a.authorId), ...[...items.values()].flatMap((i) => (i ? [i.authorId] : []))])]);
  const nm = (id: string) => people.get(id)?.name ?? "Former member";

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <div><h1 className="h1">{t("Moderation queue")}</h1><p className="muted">{t("Reports from members and appeals from authors. Hiding, restoring and decisions are recorded in the audit log, and authors get a notification.")}</p></div>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">{t("Appeals (")}{appeals.length})</h2>
        {appeals.map((a) => {
          const it = items.get(`${t(valueLabel(a.kind))}:${a.targetId}`);
          return (
            <div key={a.id} className="card space-y-2 text-sm" data-testid="appeal">
              <p className="text-xs text-stone-500">{NOUN[a.kind]} by {nm(a.authorId)}{" "}{t("· appealed")}{" "}{when(a.createdAt)}{a.authorId === ctx.user.id ? t(" · your own, so someone else decides") : ""}</p>
              <p className="whitespace-pre-wrap rounded bg-stone-50 p-2">{it?.text ?? t("(no longer exists)")}</p>
              {it?.reason && <p className="text-xs">{t("Hidden because:")}{" "}{it.reason}</p>}
              <p><b>{t("Why it should come back:")}</b> {a.reason}</p>
              {a.authorId !== ctx.user.id && it && (
                <div className="flex flex-wrap gap-2">
                  <ActionForm action={decide}><input type="hidden" name="appealId" value={a.id} /><input type="hidden" name="restore" value="1" /><Submit className="btn btn-sm">{t("Restore it")}</Submit></ActionForm>
                  <ActionForm action={decide} className="flex gap-1"><input type="hidden" name="appealId" value={a.id} /><input type="hidden" name="restore" value="0" />
                    <input name="note" aria-label={t("Why it stays hidden")} placeholder={t("Why it stays hidden")} className="input py-1 text-xs" /><Submit className="btn-secondary btn-sm">{t("Keep hidden")}</Submit></ActionForm>
                </div>
              )}
            </div>
          );
        })}
        {!appeals.length && <p className="muted">{t("No appeals waiting.")}</p>}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">{t("Reported items (")}{groups.size})</h2>
        {groups.size > 0 ? (
          <ActionForm action={bulkModerate} className="space-y-3">
            <div className="card overflow-x-auto p-0">
              <table className="table text-sm">
                <thead><tr><th className="w-8"><span className="sr-only">{t("Pick")}</span></th><th>{t("Item")}</th><th>{t("Reports")}</th><th>{t("State")}</th></tr></thead>
                <tbody>{[...groups.entries()].map(([k, g]) => {
                  const it = items.get(k);
                  return (
                    <tr key={k} data-testid="reported">
                      <td><input type="checkbox" name="item" value={k} aria-label={fill(t("Pick %s"), NOUN[g.kind])} /></td>
                      <td className="max-w-md"><p className="text-xs text-stone-500">{NOUN[g.kind]}{it ? ` by ${nm(it.authorId)}` : ""}</p><p className="line-clamp-3 whitespace-pre-wrap">{it?.text ?? t("(no longer exists)")}</p></td>
                      <td className="text-xs">{g.reasons.length} · {g.reasons.slice(0, 3).map((r) => `“${r.reason}” (${nm(r.by)})`).join(", ")}</td>
                      <td><span className="badge">{it?.hidden ? t("Hidden") : t("Visible")}</span></td>
                    </tr>
                  );
                })}</tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input name="reason" aria-label={t("Reason shown to authors")} placeholder={t("Reason shown to authors (when hiding)")} className="input w-72 py-1 text-sm" />
              <Submit name="op" value="hide" className="btn btn-sm">{t("Hide picked")}</Submit>
              <Submit name="op" value="restore" className="btn-secondary btn-sm">{t("Restore picked")}</Submit>
              <Submit name="op" value="dismiss" className="btn-secondary btn-sm">{t("Dismiss reports")}</Submit>
            </div>
          </ActionForm>
        ) : <p className="muted">{t("No open reports.")}</p>}
      </section>
    </div>
  );
}
