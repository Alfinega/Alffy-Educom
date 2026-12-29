import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePage } from "@/lib/auth";
import { idParam } from "@/lib/ids";
import { kampalaDay, kampalaTime } from "@/lib/events";
import { requestView } from "@/lib/questions";
import { KIND_LABEL, STATUS_LABEL } from "@/lib/question-rules";
import { todayUG } from "@/lib/queries";
import { CloseForm, ReplyForm, SessionForm } from "../forms";
import { fill } from "@/lib/i18n-dict";
import { getT } from "@/lib/i18n";
import { dateLocale } from "@/lib/i18n-format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Question") };
}

/** One question, session request or piece of feedback, with its messages (C-EDU-115). */
export default async function Question({ params }: PageProps<"/questions/[id]">) {
  const { t, locale } = await getT();
  const ctx = await requirePage("learning.study", "learning.teach", "portal", "hr.self", "settings.manage", "safeguarding.manage");
  const r = await requestView(ctx, idParam((await params).id)).catch(() => null);
  if (!r) notFound();
  const when = new Intl.DateTimeFormat(dateLocale(locale), { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" });
  const open = r.status !== "closed", party = r.seat !== "overseer";
  return (
    <div className="max-w-3xl space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><Link href="/questions" className="text-sm text-stone-500">{t("← Questions and feedback")}</Link><h1 className="h1">{r.title}</h1>
          <p className="muted">{t(KIND_LABEL[r.kind])} · {fill(t("from %s"), r.from)} · {fill(t("to %s"), r.to ?? t("the school"))}{r.subject ? ` · ${r.subject}` : ""} · {t(STATUS_LABEL[r.status])}</p></div>
        {open && party && <CloseForm id={r.id} />}
      </div>
      {r.sessionAt && <p className="card border-brand-500 text-sm"><b>{t("Session")}</b>: {when.format(r.sessionAt)}, {r.sessionPlace}</p>}
      <ol className="space-y-3">
        {r.messages.map((m) => (
          <li key={m.id} className={`card space-y-1 text-sm ${m.mine ? "ms-6 bg-brand-50" : "me-6"}`}><p className="text-xs text-stone-500">{m.mine ? t("You") : m.name} · {when.format(m.createdAt)}</p><p className="whitespace-pre-wrap break-words">{m.body}</p></li>
        ))}
      </ol>
      {open && party && <ReplyForm key={r.messages.length} id={r.id} />}
      {open && r.seat === "answerer" && r.kind !== "feedback" && <SessionForm id={r.id} today={todayUG()} day={r.sessionAt ? kampalaDay(r.sessionAt) : ""} time={r.sessionAt ? kampalaTime(r.sessionAt) : ""} place={r.sessionPlace} />}
      {!party && <p className="muted text-sm">{t("You can read this, but only the two people in it write here.")}</p>}
    </div>
  );
}
