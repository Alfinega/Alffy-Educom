import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { and, isNull, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requireCtx } from "@/lib/auth";
import { isSystemStaff } from "@/lib/chain-rules";
import { API_SCOPES, SCOPE_IDS, type ApiScope } from "@/lib/api-scopes";
import { ActionForm, Submit } from "@/components/action-form";
import { approveProvider, providerStatus } from "./actions";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Approved providers") };
}

/** The registry of outside services schools may connect (C-EDU-057). EDUCOM staff only. */
export default async function Providers() {
  const { t } = await getT();
  const ctx = await requireCtx();
  if (!isSystemStaff(ctx.user.systemRole)) redirect("/dashboard");
  const [list, counts] = await Promise.all([
    db.select().from(s.providers).orderBy(s.providers.name),
    db.select({ id: s.providerLinks.providerId, n: sql<number>`count(*)::int` }).from(s.providerLinks).where(and(isNull(s.providerLinks.revokedAt))).groupBy(s.providerLinks.providerId),
  ]);
  const n = new Map(counts.map((c) => [c.id, c.n]));
  return (
    <div className="space-y-6">
      <div><Link href="/platform" className="text-sm text-stone-500">{t("← Platform")}</Link><h1 className="h1">{t("Approved providers")}</h1>
        <p className="muted">{t("Outside services EDUCOM has checked. Schools can connect only these, and only with the access listed. Suspending one stops its keys and webhooks at every school at once, and their admins are told.")}</p></div>
      {list.map((p) => (
        <div key={p.id} className="card space-y-2 text-sm" data-testid="provider">
          <div className="flex flex-wrap justify-between gap-2"><b>{p.name}</b><span className="badge">{p.status === "approved" ? t("Approved") : t("Suspended")} · {n.get(p.id) ?? 0} schools</span></div>
          <p className="muted">{p.description} · {p.website} · {p.contactEmail}</p>
          <p className="text-xs">{t("May ask for:")}{" "}{p.scopes.map((x) => API_SCOPES[x as ApiScope]?.label ?? x).join("; ")}</p>
          {p.statusReason && <p className="text-xs text-amber-800">{p.statusReason}</p>}
          {p.status === "approved" ? (
            <ActionForm action={providerStatus} className="flex gap-1"><input type="hidden" name="id" value={p.id} /><input type="hidden" name="status" value="suspended" />
              <input name="reason" aria-label={t("Why")} placeholder={t("Why it's suspended")} className="input py-1 text-xs" /><Submit className="btn-secondary btn-sm">{t("Suspend")}</Submit></ActionForm>
          ) : (
            <ActionForm action={providerStatus}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="status" value="approved" /><Submit className="btn-secondary btn-sm">{t("Reinstate")}</Submit></ActionForm>
          )}
        </div>
      ))}
      <ActionForm action={approveProvider} resetOnSuccess className="card space-y-2 text-sm">
        <h2 className="font-semibold">{t("Approve a provider")}</h2>
        <div className="grid gap-2 sm:grid-cols-3">
          <input name="name" aria-label={t("Name")} placeholder={t("Name")} className="input" required />
          <input name="website" aria-label={t("Website")} placeholder="https://" className="input" required />
          <input name="contactEmail" aria-label={t("Contact email")} placeholder={t("Contact email")} className="input" required />
        </div>
        <textarea name="description" aria-label={t("What it does")} placeholder={t("What it does for schools")} className="input" required />
        <div className="flex flex-wrap gap-3">{SCOPE_IDS.map((x) => <label key={x} className="flex items-center gap-1 text-xs"><input type="checkbox" name="scopes" value={x} />{API_SCOPES[x].label}</label>)}</div>
        <Submit>{t("Approve")}</Submit>
      </ActionForm>
    </div>
  );
}
