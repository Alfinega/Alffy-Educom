import type { Metadata } from "next";
import Link from "next/link";
import { and, count, desc, eq, inArray } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage, requireModule } from "@/lib/auth";
import { windowOf } from "@/lib/exams";
import { myEnrolment, teachOptions } from "@/lib/learning";
import { ActionForm, FormFieldError, Submit } from "@/components/action-form";
import { createExam } from "./actions";
import { getLoc, getT } from "@/lib/i18n";
import { valueLabel } from "@/lib/i18n-format";
import { fill } from "@/lib/i18n-dict";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Exams") };
}
const when = (d: Date, loc = "en-GB") => d.toLocaleString(loc, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" });
const kampalaLocal = (ms: number) => new Date(ms + 3 * 3600_000).toISOString().slice(0, 16);

export default async function Exams() {
  const { t } = await getT();
  const loc = await getLoc();
  const ctx = await requirePage("learning.teach", "learning.study");
  requireModule(ctx, "exams");
  const nowMs = new Date().getTime();

  if (!ctx.perms.has("learning.teach")) {
    const me = await myEnrolment(ctx);
    if (!me) return <div className="card"><h1 className="h1">{t("Exams")}</h1><p className="muted">{t("You're not in a class this year.")}</p></div>;
    const list = await db.select({ e: s.exams, subject: s.subjects.name }).from(s.exams).innerJoin(s.subjects, eq(s.subjects.id, s.exams.subjectId))
      .where(and(eq(s.exams.streamId, me.streamId), inArray(s.exams.status, ["scheduled", "released"]))).orderBy(desc(s.exams.opensAt));
    const atts = list.length ? await db.select().from(s.examAttempts).where(and(eq(s.examAttempts.studentId, me.student.id), inArray(s.examAttempts.examId, list.map((x) => x.e.id)))) : [];
    return (
      <div className="space-y-6">
        <h1 className="h1">{t("My exams")}</h1>
        <div className="card overflow-x-auto p-0"><table className="table"><thead><tr><th>{t("Subject")}</th><th>{t("Exam")}</th><th>{t("Opens")}</th><th>{t("Closes")}</th><th>{t("Length")}</th><th>{t("Status")}</th></tr></thead>
          <tbody>{list.map(({ e, subject }) => {
            const a = atts.find((x) => x.examId === e.id);
            const w = windowOf(e);
            const status = e.status === "released" ? (a ? `Result: ${a.score}` : "Missed") : a?.submittedAt ? "Submitted" : a ? "In progress" : w === "open" ? "Open now" : w === "not_open" ? "Upcoming" : "Missed";
            return <tr key={e.id}><td>{subject}</td><td><Link className="text-brand-700 underline" href={`/exams/${e.id}`}>{e.title}</Link></td><td className="text-xs">{when(e.opensAt, loc)}</td><td className="text-xs">{when(e.closesAt, loc)}</td><td>{fill(t("%s min"), e.durationMin)}</td>
              <td><span className={`badge ${status === "Open now" || status === "In progress" ? "bg-amber-100 text-amber-800" : ""}`}>{status.startsWith("Result: ") ? fill(t("Result: %s"), status.slice(8)) : t(status)}</span></td></tr>;
          })}{!list.length && <tr><td colSpan={6} className="muted text-center">{t("No exams scheduled.")}</td></tr>}</tbody></table></div>
      </div>
    );
  }

  const { pairs, streamName, subjectName } = await teachOptions(ctx);
  const all = pairs.length ? await db.select().from(s.exams).where(and(eq(s.exams.schoolId, ctx.school.id), inArray(s.exams.streamId, [...new Set(pairs.map((p) => p.streamId))]))).orderBy(desc(s.exams.opensAt)).limit(100) : [];
  const visible = all.filter((e) => pairs.some((p) => p.streamId === e.streamId && p.subjectId === e.subjectId));
  const ids = visible.map((e) => e.id);
  const qn = ids.length ? await db.select({ id: s.examQuestions.examId, n: count() }).from(s.examQuestions).where(inArray(s.examQuestions.examId, ids)).groupBy(s.examQuestions.examId) : [];
  const an = ids.length ? await db.select({ id: s.examAttempts.examId, n: count() }).from(s.examAttempts).where(inArray(s.examAttempts.examId, ids)).groupBy(s.examAttempts.examId) : [];
  const start = Math.ceil(nowMs / 3600_000) * 3600_000 + 86_400_000;

  return (
    <div className="space-y-6">
      <div><div className="flex flex-wrap items-center justify-between gap-2"><h1 className="h1">{t("Exams")}</h1><Link className="btn-secondary btn-sm" href="/exams/bank">{t("Question bank")}</Link></div><p className="muted">{t("Online exams with a timer, autosave, shuffled questions and a grace period for dropped connections. Leaving the exam tab is counted for your review; it never ends a student's exam.")}</p></div>
      {pairs.length ? (
        <ActionForm action={createExam} resetOnSuccess className="card space-y-3">
          <h2 className="font-semibold">{t("New exam")}</h2>
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="sm:col-span-2"><label className="label" htmlFor="pair">{t("Class and subject")}</label><select id="pair" name="pair" className="input" required>{pairs.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</select></div>
            <div className="sm:col-span-2"><label className="label" htmlFor="title">{t("Title")}</label><input id="title" name="title" className="input" required /><FormFieldError name="title" /></div>
            <div><label className="label" htmlFor="opensAt">{t("Opens (Kampala time)")}</label><input id="opensAt" name="opensAt" type="datetime-local" defaultValue={kampalaLocal(start)} className="input" required /><FormFieldError name="opensAt" /></div>
            <div><label className="label" htmlFor="closesAt">{t("Closes")}</label><input id="closesAt" name="closesAt" type="datetime-local" defaultValue={kampalaLocal(start + 2 * 3600_000)} className="input" required /><FormFieldError name="closesAt" /></div>
            <div><label className="label" htmlFor="durationMin">{t("Minutes per student")}</label><input id="durationMin" name="durationMin" type="number" min={5} max={300} defaultValue={60} className="input" required /><FormFieldError name="durationMin" /></div>
            <label className="flex items-center gap-2 pt-6 text-sm"><input type="checkbox" name="shuffle" defaultChecked />{" "}{t("Shuffle question order")}</label>
            <div className="sm:col-span-4"><label className="label" htmlFor="instructions">{t("Instructions (optional)")}</label><textarea id="instructions" name="instructions" className="input min-h-20" /></div>
          </div>
          <Submit>{t("Create draft")}</Submit>
        </ActionForm>
      ) : <p className="card muted">{t("You have no classes assigned to teach.")}</p>}
      <div className="card overflow-x-auto p-0"><table className="table"><thead><tr><th>{t("Class · subject")}</th><th>{t("Exam")}</th><th>{t("Opens")}</th><th>{t("Questions")}</th><th>{t("Started")}</th><th>{t("Status")}</th></tr></thead>
        <tbody>{visible.map((e) => (
          <tr key={e.id}><td className="text-xs">{streamName(e.streamId)} · {subjectName(e.subjectId)}</td><td><Link className="text-brand-700 underline" href={`/exams/${e.id}`}>{e.title}</Link></td><td className="text-xs">{when(e.opensAt, loc)}</td>
            <td>{qn.find((x) => x.id === e.id)?.n ?? 0}</td><td>{an.find((x) => x.id === e.id)?.n ?? 0}</td><td><span className="badge">{t(valueLabel(e.status))}</span></td></tr>
        ))}{!visible.length && <tr><td colSpan={6} className="muted text-center">{t("No exams yet.")}</td></tr>}</tbody></table></div>
    </div>
  );
}
