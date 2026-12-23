import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireCtx } from "@/lib/auth";
import { getDomain, listPages, maySiteEdit, siteCode } from "@/lib/site";
import { HOME } from "@/lib/site-rules";
import { QuickForm, RowAction } from "@/components/quick-form";
import { checkSiteDomain, newPage, publishSitePage, removeSiteDomain, saveDomain } from "./actions";
import { fill } from "@/lib/i18n-dict";
import { getT } from "@/lib/i18n";
import { valueLabel } from "@/lib/i18n-format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("School website") };
}
const when = (d: Date) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Kampala" }).format(d);
const STATUS = { pending: "Waiting for your DNS records", verified: "Proved yours; EDUCOM is connecting it", connected: "Connected" } as const;

/** The school website builder (C-EDU-086): pages made of blocks, published at EDUCOM's address or the school's own domain. */
export default async function Website() {
  const { t } = await getT();
  const ctx = await requireCtx();
  if (!maySiteEdit(ctx)) redirect("/dashboard");
  const [pages, domain] = await Promise.all([listPages(ctx), getDomain(ctx)]);
  const code = siteCode(ctx.school.code), live = pages.filter((p) => p.published);
  return (
    <div className="space-y-6">
      <div><h1 className="h1">{t("School website")}</h1>
        <p className="muted">{t("Build your school's public pages. Published pages show at")}{" "}<Link className="underline" href={`/sites/${code}`}>/sites/{code}</Link>{domain?.status === "connected" ? <>{" "}{t("and at")}{" "}<a className="underline" href={`https://${domain.domain}`} rel="noopener noreferrer" target="_blank">{domain.domain}</a></> : null}{t(". Only the school's name, motto, address, phone and email are shown, never anything about students or staff.")}</p></div>
      {!pages.some((p) => p.slug === HOME) && <p className="rounded border border-amber-300 bg-amber-50 p-2 text-sm dark:border-amber-700 dark:bg-amber-950">{t("Start with a home page: use the address")}{" "}<b>home</b>.</p>}
      <QuickForm action={newPage} title={t("New page")} cols={3} submit={t("Create")} fields={[
        { name: "title", label: t("Title"), required: true, placeholder: t("Admissions") },
        { name: "slug", label: t("Address"), required: true, placeholder: pages.length ? "admissions" : "home" },
      ]} />
      <section className="space-y-2"><h2 className="h2">{t("Pages (")}{pages.length})</h2>
        {pages.length ? <div className="card overflow-x-auto p-0"><table className="table text-sm"><thead><tr><th>{t("Title")}</th><th>{t("Address")}</th><th>{t("Status")}</th><th>{t("Changed")}</th><th /></tr></thead>
          <tbody>{pages.map((p) => <tr key={p.id}><td><Link className="underline" href={`/website/${p.id}`}>{p.title}</Link></td><td className="font-mono">{p.slug}</td><td>{p.published ? t("Published") : t("Draft")}{p.inMenu ? "" : t(" · not in menu")}</td><td>{when(p.updatedAt)}</td>
            <td><RowAction action={publishSitePage} hidden={{ id: p.id, published: p.published ? "0" : "1" }} label={p.published ? t("Unpublish") : t("Publish")} /></td></tr>)}</tbody></table></div>
          : <p className="muted text-sm">{t("No pages yet.")}</p>}
        {live.length > 0 && <p className="muted text-sm">{fill(t("%s published."), live.length)}</p>}
      </section>
      <section className="card space-y-3"><h2 className="h2">{t("Your own domain")}</h2>
        <p className="muted text-sm">{t("Use an address like www.yourschool.ac.ug for the website. Add two records at the company you bought the domain from, then press Check.")}</p>
        <QuickForm action={saveDomain} cols={2} submit={domain ? t("Change domain") : t("Save domain")} reset={false} fields={[{ name: "domain", label: t("Domain"), required: true, placeholder: "www.yourschool.ac.ug", defaultValue: domain?.domain ?? "" }]} />
        {domain && <>
          <p className="text-sm"><b>{domain.domain}</b>: {STATUS[domain.status]}{domain.lastCheckAt ? fill(t(" · checked %s"), when(domain.lastCheckAt)) : ""}</p>
          {domain.lastResult && <p className="text-sm" data-testid="domain-result">{domain.lastResult}</p>}
          <div className="overflow-x-auto"><table className="table text-sm" data-testid="dns-records"><thead><tr><th>{t("Type")}</th><th>{t("Name")}</th><th>{t("Value")}</th></tr></thead><tbody>{domain.records.map((r) => <tr key={r.type}><td>{t(valueLabel(r.type))}</td><td className="font-mono">{r.name}</td><td className="break-all font-mono">{r.value}</td></tr>)}</tbody></table></div>
          <div className="flex gap-2"><RowAction action={checkSiteDomain} hidden={{}} label={t("Check")} className="btn" /><RowAction action={removeSiteDomain} hidden={{}} label={t("Remove domain")} /></div>
        </>}
      </section>
    </div>
  );
}
