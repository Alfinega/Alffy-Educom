import type { Metadata } from "next";
import Link from "next/link";
import { requirePage } from "@/lib/auth";
import { listRequests, mayAsk, mayGiveFeedback, mayOversee, type Box } from "@/lib/questions";
import { KIND_LABEL, STATUS_LABEL } from "@/lib/question-rules";
import { fill } from "@/lib/i18n-dict";
import { getT } from "@/lib/i18n";
import { dateLocale } from "@/lib/i18n-format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Questions and feedback") };
}

/** Questions to teachers, session requests and feedback to the school (C-EDU-115). */
export default async function Questions({ searchParams }: { searchParams: Promise<{ box?: string }> }) {
  const { t, locale } = await getT();
  const ctx = await requirePage("learning.study", "learning.teach", "portal", "hr.self", "settings.manage", "safeguarding.manage");
  const ask = mayAsk(ctx), oversee = mayOversee(ctx), answers = ctx.perms.has("learning.teach") || ctx.perms.has("settings.manage");
  const want = (await searchParams).box;
  const box: Box = want === "all" && oversee ? "all" : want === "mine" || !answers ? "mine" : "to_me";
  const rows = await listRequests(ctx, box);
  const when = new Intl.DateTimeFormat(dateLocale(locale), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" });
  const tab = (b: Box, label: string) => <Link href={`/questions?box=${b}`} className={box === b ? "btn btn-sm" : "btn-secondary btn-sm"} aria-current={box === b ? "page" : undefined}>{label}</Link>;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h1 className="h1">{t("Questions and feedback")}</h1><p className="muted">{ask ? t("Ask one of your teachers a question, ask for a session, or tell the school what could be better.") : answers ? t("Questions from students in your classes, and feedback for the school.") : t("Tell the school what works and what could be better.")}</p></div>
        <div className="flex flex-wrap gap-2">{ask && <Link href="/questions/new" className="btn">{t("Ask a teacher")}</Link>}{mayGiveFeedback(ctx) && <Link href="/questions/new?kind=feedback" className="btn-secondary">{t("Give feedback")}</Link>}</div>
      </div>
      {(answers || oversee) && <nav className="flex flex-wrap gap-2" aria-label={t("Which ones")}>{answers && tab("to_me", t("For me"))}{tab("mine", t("Sent by me"))}{oversee && tab("all", t("Whole school"))}</nav>}
      {box === "all" && <p className="muted text-sm">{t("You can read these to keep students safe. Opening someone else's question is written in the audit log.")}</p>}
      <ul className="space-y-2">
        {rows.map((r) => (
          <li key={r.id}><Link href={`/questions/${r.id}`} className="card flex flex-wrap items-center justify-between gap-2 text-sm hover:border-brand-500">
            <span className="min-w-0 space-y-1"><b className="block truncate">{r.title}</b><span className="text-stone-600">{t(KIND_LABEL[r.kind])} · {box === "mine" ? fill(t("to %s"), r.to ?? t("the school")) : fill(t("from %s"), r.from)}{box === "all" && r.to ? ` · ${fill(t("to %s"), r.to)}` : ""}{r.subject ? ` · ${r.subject}` : ""} · {when.format(r.updatedAt)}</span></span>
            <span className="badge">{t(STATUS_LABEL[r.status])}</span>
          </Link></li>
        ))}
      </ul>
      {!rows.length && <p className="card text-stone-500">{t("Nothing here yet.")}</p>}
      {ctx.perms.has("safeguarding.report") && <p className="text-sm text-stone-600">{t("Worried about someone's safety, or your own?")}{" "}<Link href="/safeguarding" className="font-medium text-brand-700 underline">{t("Report a concern")}</Link></p>}
    </div>
  );
}
