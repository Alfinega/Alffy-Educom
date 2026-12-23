import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { publicSiteByDomain } from "@/lib/site";
import { HOME } from "@/lib/site-rules";
import { SchoolSite } from "@/components/school-site";
import { getT } from "@/lib/i18n";

/* A school's public website on its own domain (C-EDU-086). src/proxy.ts sends requests for any host that isn't EDUCOM's here. */
type P = { params: Promise<{ host: string; slug?: string[] }> };
async function load({ params }: P) {
  const { host, slug } = await params;
  if (slug && slug.length > 1) return null;
  const site = await publicSiteByDomain(decodeURIComponent(host));
  const page = slug?.[0] ?? HOME;
  if (!site || !site.pages.some((p) => p.slug === page)) return null;
  return { site, page };
}
export async function generateMetadata(p: P): Promise<Metadata> {
  const x = await load(p);
  if (!x) return { title: "Not found" };
  const pg = x.site.pages.find((y) => y.slug === x.page)!;
  return { title: { absolute: pg.slug === HOME ? x.site.school.name : `${pg.title} · ${x.site.school.name}` } };
}
export default async function HostPage(p: P) {
  const x = await load(p);
  if (!x) notFound();
  const { t, locale } = await getT();
  return <SchoolSite site={x.site} slug={x.page} base="" locale={locale} t={t} />;
}
