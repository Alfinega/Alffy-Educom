import type { Metadata } from "next";
import Link from "next/link";
import { requirePage } from "@/lib/auth";
import { AUDIT_PAGE_SIZE, auditQuery, parseAuditFilter } from "@/lib/audit-filter";
import { auditChoices, searchAudit } from "@/lib/audit-search";
import { currentLocale, getT } from "@/lib/i18n";
import { actionText, areaLabel, dateLocale } from "@/lib/i18n-format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Audit log") };
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function Audit({ searchParams }: PageProps<"/audit">) {
  const { t } = await getT();
  const ctx = await requirePage("audit.view");
  const loc = dateLocale(await currentLocale());
  const sp = await searchParams;
  const f = parseAuditFilter(sp);
  const [{ rows, total }, choices] = await Promise.all([searchAudit(ctx.school.id, f), auditChoices(ctx.school.id)]);
  const pages = Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE));
  const filtered = Boolean(f.user || f.action || f.entity || f.entityId || f.q || f.from || f.to);
  return (
    <div className="space-y-6">
      <div><h1 className="h1">{t("Audit log")}</h1><p className="muted">{t("Every change in this school, newest first. Kept for 7 years and can't be edited or deleted.")}</p></div>
      <form className="card grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div><label className="label" htmlFor="a-user">{t("Who")}</label>
          <select id="a-user" name="user" defaultValue={one(sp.user)} className="input"><option value="">{t("Anyone")}</option><option value="system">{t("System (no person)")}</option>{choices.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
        <div><label className="label" htmlFor="a-action">{t("Action")}</label>
          <select id="a-action" name="action" defaultValue={one(sp.action)} className="input"><option value="">{t("Any action")}</option>
            <optgroup label={t("Whole area")}>{choices.areas.map((a) => <option key={a} value={a}>{t(areaLabel(a.slice(0, -1)))}{" "}{t("(all)")}</option>)}</optgroup>
            <optgroup label={t("One action")}>{choices.actions.map((a) => <option key={a} value={a}>{actionText(t, a)} ({a})</option>)}</optgroup></select></div>
        <div><label className="label" htmlFor="a-entity">{t("Record type")}</label>
          <select id="a-entity" name="entity" defaultValue={one(sp.entity)} className="input"><option value="">{t("Any")}</option>{choices.entities.map((e) => <option key={e} value={e}>{e}</option>)}</select></div>
        <div><label className="label" htmlFor="a-id">{t("Record id")}</label><input id="a-id" name="entityId" defaultValue={one(sp.entityId)} className="input font-mono text-xs" /></div>
        <div><label className="label" htmlFor="a-q">{t("Words in the details")}</label><input id="a-q" name="q" defaultValue={one(sp.q)} className="input" placeholder={t("A name, number or IP address")} /></div>
        <div><label className="label" htmlFor="a-from">{t("From")}</label><input id="a-from" type="date" name="from" defaultValue={one(sp.from)} className="input" /></div>
        <div><label className="label" htmlFor="a-to">{t("To")}</label><input id="a-to" type="date" name="to" defaultValue={one(sp.to)} className="input" /></div>
        <div className="flex items-end gap-2"><button className="btn">{t("Search")}</button>{filtered && <Link className="btn-secondary" href="/audit">{t("Clear")}</Link>}</div>
      </form>
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <p className="text-stone-600">{total.toLocaleString("en-UG")} {total === 1 ? "entry" : "entries"}{filtered ? " match" : ""}{t(". Page")}{" "}{f.page} of {pages}.</p>
        <a className="btn-secondary btn-sm" href={`/api/audit/export?${auditQuery(sp)}`}>{t("Download these as CSV")}</a>
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>{t("When")}</th><th>{t("Who")}</th><th>{t("Action")}</th><th>{t("Record")}</th><th>{t("Details")}</th><th>IP</th></tr></thead>
          <tbody>
            {rows.map(({ a, name }) => (
              <tr key={a.id}>
                <td className="whitespace-nowrap text-xs">{a.createdAt.toLocaleString(loc, { timeZone: "Africa/Kampala" })}</td>
                <td className="text-xs">{a.userId ? <Link className="underline" href={`/audit?${auditQuery({}, { user: a.userId })}`}>{name ?? t("Removed user")}</Link> : t("System")}</td>
                <td className="text-xs"><Link className="underline" href={`/audit?${auditQuery(sp, { action: a.action })}`} title={a.action}>{actionText(t, a.action)}</Link></td>
                <td className="text-xs">{a.entity}{a.entityId && <> · <Link className="font-mono underline" href={`/audit?${auditQuery({}, { entity: a.entity, entityId: a.entityId })}`}>{a.entityId.slice(0, 8)}</Link></>}</td>
                <td className="max-w-md truncate font-mono text-xs text-stone-500" title={JSON.stringify(a.meta)}>{JSON.stringify(a.meta)}</td>
                <td className="font-mono text-xs text-stone-500">{a.ip ?? ""}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={6} className="py-8 text-center text-stone-500">{t("Nothing matches.")}</td></tr>}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <nav className="flex justify-between text-sm">
          {f.page > 1 ? <Link className="btn-secondary btn-sm" href={`/audit?${auditQuery(sp, { page: f.page - 1 })}`}>{t("Newer")}</Link> : <span />}
          {f.page < pages ? <Link className="btn-secondary btn-sm" href={`/audit?${auditQuery(sp, { page: f.page + 1 })}`}>{t("Older")}</Link> : <span />}
        </nav>
      )}
    </div>
  );
}
