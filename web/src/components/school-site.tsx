import Link from "next/link";
import { markdownToHtml } from "@/lib/workspace-rules";
import { HOME, type Block } from "@/lib/site-rules";
import { LanguagePicker } from "@/components/language-picker";
import type { Locale } from "@/lib/i18n-dict";

/* A school's public website (C-EDU-086). base is "/sites/<code>" on EDUCOM's address, or "" on the school's own domain. */

type Site = { school: { name: string; motto: string | null; address: string | null; phone: string | null; email: string | null }; pages: { slug: string; title: string; blocks: Block[]; inMenu: boolean }[] };

const href = (base: string, link: string) => (/^(https:|mailto:|tel:)/i.test(link) ? link : link === HOME ? base || "/" : `${base}/${link}`);
const external = (link: string) => /^https:/i.test(link);

function BlockView({ b, base, school, t }: { b: Block; base: string; school: Site["school"]; t: (s: string) => string }) {
  if (b.type === "hero") return (
    <section className="rounded-2xl bg-stone-900 px-6 py-16 text-center text-white">
      <h1 className="text-4xl font-bold">{b.title}</h1>
      {b.subtitle && <p className="mx-auto mt-3 max-w-2xl text-lg text-stone-200">{b.subtitle}</p>}
      {b.buttonLabel && b.buttonLink && <a href={href(base, b.buttonLink)} {...(external(b.buttonLink) ? { rel: "noopener noreferrer nofollow", target: "_blank" } : {})} className="mt-6 inline-block rounded-lg bg-white px-5 py-2 font-semibold text-stone-900">{b.buttonLabel}</a>}
    </section>
  );
  if (b.type === "text") return <article className="prose max-w-none dark:prose-invert" dangerouslySetInnerHTML={{ __html: markdownToHtml(b.markdown) }} />;
  if (b.type === "cards") return <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{b.cards.map((c, i) => <div key={i} className="rounded-xl border p-5"><h3 className="text-lg font-semibold">{c.title}</h3><p className="mt-1 whitespace-pre-line text-stone-600 dark:text-stone-300">{c.text}</p></div>)}</section>;
  if (b.type === "button") return <p><a href={href(base, b.link)} {...(external(b.link) ? { rel: "noopener noreferrer nofollow", target: "_blank" } : {})} className="inline-block rounded-lg bg-stone-900 px-5 py-2 font-semibold text-white dark:bg-white dark:text-stone-900">{b.label}</a></p>;
  if (b.type === "contact") return (
    <section className="rounded-xl border p-5" data-block="contact"><h2 className="text-xl font-semibold">{t("Contact us")}</h2>
      <ul className="mt-2 space-y-1">{school.address && <li>{school.address}</li>}{school.phone && <li><a className="underline" href={`tel:${school.phone.replace(/[^+0-9]/g, "")}`}>{school.phone}</a></li>}{school.email && <li><a className="underline" href={`mailto:${school.email}`}>{school.email}</a></li>}</ul>
    </section>
  );
  return <hr className="border-stone-200 dark:border-stone-700" />;
}

export function SchoolSite({ site, slug, base, locale, t }: { site: Site; slug: string; base: string; locale: Locale; t: (s: string) => string }) {
  const page = site.pages.find((p) => p.slug === slug);
  if (!page) return null;
  const menu = site.pages.filter((p) => p.inMenu);
  return (
    <div className="min-h-screen bg-white text-stone-900 dark:bg-stone-950 dark:text-stone-100" data-school-site>
      <header className="border-b dark:border-stone-800"><div className="flex w-full flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4 sm:px-8">
        <Link href={base || "/"} className="min-w-0 text-lg font-bold">{site.school.name}</Link>
        <div className="ms-auto flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2"><nav aria-label={t("Main")} className="flex flex-wrap gap-x-4 gap-y-2 text-sm">{menu.map((p) => <Link key={p.slug} href={href(base, p.slug)} aria-current={p.slug === slug ? "page" : undefined} className={`whitespace-nowrap ${p.slug === slug ? "font-semibold underline" : ""}`}>{p.title}</Link>)}</nav>
          <LanguagePicker locale={locale} label={t("Language")} /></div>
      </div></header>
      <main className="mx-auto max-w-5xl space-y-8 px-4 py-8">{page.blocks.map((b, i) => <BlockView key={i} b={b} base={base} school={site.school} t={t} />)}</main>
      <footer className="border-t py-6 text-center text-xs text-stone-500 dark:border-stone-800">{site.school.motto && <p className="mb-1 italic">{site.school.motto}</p>}<p>{site.school.name} · {t("Website by EDUCOM")}</p></footer>
    </div>
  );
}
