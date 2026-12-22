import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireCtx } from "@/lib/auth";
import { getDomain, listPages, maySiteEdit, siteCode } from "@/lib/site";
import { HOME } from "@/lib/site-rules";
import { QuickForm, RowAction } from "@/components/quick-form";
import { checkSiteDomain, newPage, publishSitePage, removeSiteDomain, saveDomain } from "./actions";

export const metadata: Metadata = { title: "School website" };
const when = (d: Date) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Kampala" }).format(d);
const STATUS = { pending: "Waiting for your DNS records", verified: "Proved yours; EDUCOM is connecting it", connected: "Connected" } as const;

/** The school website builder (C-EDU-086): pages made of blocks, published at EDUCOM's address or the school's own domain. */
export default async function Website() {
  const ctx = await requireCtx();
  if (!maySiteEdit(ctx)) redirect("/dashboard");
  const [pages, domain] = await Promise.all([listPages(ctx), getDomain(ctx)]);
  const code = siteCode(ctx.school.code), live = pages.filter((p) => p.published);
  return (
    <div className="space-y-6">
      <div><h1 className="h1">School website</h1>
        <p className="muted">Build your school&apos;s public pages. Published pages show at <Link className="underline" href={`/sites/${code}`}>/sites/{code}</Link>{domain?.status === "connected" ? <> and at <a className="underline" href={`https://${domain.domain}`} rel="noopener noreferrer" target="_blank">{domain.domain}</a></> : null}. Only the school&apos;s name, motto, address, phone and email are shown, never anything about students or staff.</p></div>
      {!pages.some((p) => p.slug === HOME) && <p className="rounded border border-amber-300 bg-amber-50 p-2 text-sm dark:border-amber-700 dark:bg-amber-950">Start with a home page: use the address <b>home</b>.</p>}
      <QuickForm action={newPage} title="New page" cols={3} submit="Create" fields={[
        { name: "title", label: "Title", required: true, placeholder: "Admissions" },
        { name: "slug", label: "Address", required: true, placeholder: pages.length ? "admissions" : "home" },
      ]} />
      <section className="space-y-2"><h2 className="h2">Pages ({pages.length})</h2>
        {pages.length ? <div className="card overflow-x-auto p-0"><table className="table text-sm"><thead><tr><th>Title</th><th>Address</th><th>Status</th><th>Changed</th><th /></tr></thead>
          <tbody>{pages.map((p) => <tr key={p.id}><td><Link className="underline" href={`/website/${p.id}`}>{p.title}</Link></td><td className="font-mono">{p.slug}</td><td>{p.published ? "Published" : "Draft"}{p.inMenu ? "" : " · not in menu"}</td><td>{when(p.updatedAt)}</td>
            <td><RowAction action={publishSitePage} hidden={{ id: p.id, published: p.published ? "0" : "1" }} label={p.published ? "Unpublish" : "Publish"} /></td></tr>)}</tbody></table></div>
          : <p className="muted text-sm">No pages yet.</p>}
        {live.length > 0 && <p className="muted text-sm">{live.length} published.</p>}
      </section>
      <section className="card space-y-3"><h2 className="h2">Your own domain</h2>
        <p className="muted text-sm">Use an address like www.yourschool.ac.ug for the website. Add two records at the company you bought the domain from, then press Check.</p>
        <QuickForm action={saveDomain} cols={2} submit={domain ? "Change domain" : "Save domain"} reset={false} fields={[{ name: "domain", label: "Domain", required: true, placeholder: "www.yourschool.ac.ug", defaultValue: domain?.domain ?? "" }]} />
        {domain && <>
          <p className="text-sm"><b>{domain.domain}</b>: {STATUS[domain.status]}{domain.lastCheckAt ? ` · checked ${when(domain.lastCheckAt)}` : ""}</p>
          {domain.lastResult && <p className="text-sm" data-testid="domain-result">{domain.lastResult}</p>}
          <div className="overflow-x-auto"><table className="table text-sm" data-testid="dns-records"><thead><tr><th>Type</th><th>Name</th><th>Value</th></tr></thead><tbody>{domain.records.map((r) => <tr key={r.type}><td>{r.type}</td><td className="font-mono">{r.name}</td><td className="break-all font-mono">{r.value}</td></tr>)}</tbody></table></div>
          <div className="flex gap-2"><RowAction action={checkSiteDomain} hidden={{}} label="Check" className="btn" /><RowAction action={removeSiteDomain} hidden={{}} label="Remove domain" /></div>
        </>}
      </section>
    </div>
  );
}
