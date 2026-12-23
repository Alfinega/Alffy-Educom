import type { Metadata } from "next";
import Link from "next/link";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requireModule, requirePage } from "@/lib/auth";
import { todayUG } from "@/lib/queries";
import { slipOpen } from "@/lib/parent-requests";
import { myChildren } from "@/lib/parent-links";
import { AnswerForm } from "./answer-form";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Permission slips") };
}

/** Permission slips for each of the parent's children, to answer and sign (C-EDU-038). */
export default async function ParentSlips() {
  const { t } = await getT();
  const ctx = await requirePage("portal");
  requireModule(ctx, "portal");
  const kids = await myChildren(ctx.school.id, ctx.user.id);
  const ids = [...new Set(kids.map((k) => k.st.id))];
  const enrol = ids.length ? await db.select({ studentId: s.enrolments.studentId, streamId: s.enrolments.streamId, yearId: s.enrolments.yearId }).from(s.enrolments)
    .where(and(inArray(s.enrolments.studentId, ids), eq(s.enrolments.status, "active"))) : [];
  const years = [...new Set(enrol.map((e) => e.yearId))];
  const slips = years.length ? await db.select().from(s.permissionSlips).where(and(eq(s.permissionSlips.schoolId, ctx.school.id), inArray(s.permissionSlips.yearId, years))).orderBy(desc(s.permissionSlips.dueOn)).limit(100) : [];
  const answers = slips.length && ids.length ? await db.select().from(s.slipAnswers).where(and(inArray(s.slipAnswers.slipId, slips.map((x) => x.id)), inArray(s.slipAnswers.studentId, ids))) : [];
  const today = todayUG();
  const items = slips.flatMap((slip) => kids.filter((k, i) => kids.findIndex((o) => o.st.id === k.st.id) === i)
    .filter((k) => enrol.some((e) => e.studentId === k.st.id && e.yearId === slip.yearId && (!slip.streamId || e.streamId === slip.streamId)))
    .map((k) => ({ slip, st: k.st, a: answers.find((a) => a.slipId === slip.id && a.studentId === k.st.id) })));
  const open = items.filter((i) => slipOpen(i.slip, today));
  const past = items.filter((i) => !slipOpen(i.slip, today));
  return (
    <div className="space-y-6">
      <div><Link href="/portal" className="text-sm text-stone-500">{t("← My children")}</Link>
        <h1 className="h1">{t("Permission slips")}</h1>
        <p className="muted">{t("Trips and activities the school needs your permission for. You can change your answer until the last day.")}</p></div>
      {!open.length && <div className="card muted">{t("Nothing needs your answer right now.")}</div>}
      {open.map(({ slip, st, a }) => (
        <section key={`${slip.id}-${st.id}`} className="card space-y-3">
          <div><h2 className="font-semibold">{slip.title}</h2><p className="text-sm text-stone-500">{t("For")}{" "}{st.firstName} {st.lastName}{" "}{t("· answer by")}{" "}{slip.dueOn}{slip.cost ? ` · ${slip.cost}` : ""}</p></div>
          <p className="whitespace-pre-wrap text-sm">{slip.details}</p>
          {a && <p className="text-sm text-brand-700">{t("You answered")}{" "}{a.answer === "yes" ? "yes" : "no"}{t(", signed")}{" "}{a.signedName}.</p>}
          <AnswerForm slipId={slip.id} studentId={st.id} childName={st.firstName} current={a ? { answer: a.answer, signedName: a.signedName, note: a.note } : undefined} />
        </section>
      ))}
      {past.length > 0 && (
        <details className="card"><summary className="cursor-pointer font-medium">{t("Closed slips")}</summary>
          <ul className="mt-3 space-y-1 text-sm">{past.map(({ slip, st, a }) => <li key={`${slip.id}-${st.id}`}>{slip.title} · {st.firstName}: {a ? (a.answer === "yes" ? "yes" : "no") : "no answer"}</li>)}</ul>
        </details>
      )}
    </div>
  );
}
