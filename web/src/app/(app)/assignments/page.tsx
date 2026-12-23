import type { Metadata } from "next";
import Link from "next/link";
import { and, count, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage, requireModule } from "@/lib/auth";
import { myEnrolment, teachOptions } from "@/lib/learning";
import { activeYear } from "@/lib/queries";
import { ActionForm, FormFieldError, Submit } from "@/components/action-form";
import { setAssignment } from "./actions";
import { getLoc, getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Assignments") };
}
const when = (d: Date, loc = "en-GB") => d.toLocaleString(loc, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" });

export default async function Assignments() {
  const { t } = await getT();
  const loc = await getLoc();
  const ctx = await requirePage("learning.teach", "learning.study");
  requireModule(ctx, "assignments");
  const now = new Date();

  if (!ctx.perms.has("learning.teach")) {
    const me = await myEnrolment(ctx);
    if (!me) return <div className="card"><h1 className="h1">{t("Assignments")}</h1><p className="muted">{t("You're not in a class this year.")}</p></div>;
    const list = await db.select({ a: s.assignments, subject: s.subjects.name }).from(s.assignments).innerJoin(s.subjects, eq(s.subjects.id, s.assignments.subjectId))
      .where(eq(s.assignments.streamId, me.streamId)).orderBy(desc(s.assignments.dueAt));
    const subs = list.length ? await db.select().from(s.submissions).where(and(eq(s.submissions.studentId, me.student.id), inArray(s.submissions.assignmentId, list.map((x) => x.a.id)))) : [];
    return (
      <div className="space-y-6">
        <h1 className="h1">{t("My assignments")}</h1>
        <div className="card overflow-x-auto p-0"><table className="table"><thead><tr><th>{t("Subject")}</th><th>{t("Assignment")}</th><th>{t("Due")}</th><th>{t("Status")}</th></tr></thead>
          <tbody>{list.map(({ a, subject }) => {
            const sub = subs.find((x) => x.assignmentId === a.id);
            const status = sub?.markedAt ? `Marked ${sub.score}/${a.maxScore}` : sub ? (sub.late ? "Handed in late" : "Handed in") : a.dueAt < now ? (a.allowLate ? "Overdue" : "Missed") : "To do";
            return <tr key={a.id}><td>{subject}</td><td><Link className="text-brand-700 underline" href={`/assignments/${a.id}`}>{a.title}</Link></td><td className="text-xs">{when(a.dueAt, loc)}</td>
              <td><span className={`badge ${status === "To do" || status === "Overdue" ? "bg-amber-100 text-amber-800" : ""}`}>{status}</span></td></tr>;
          })}{!list.length && <tr><td colSpan={4} className="muted text-center">{t("No assignments yet.")}</td></tr>}</tbody></table></div>
      </div>
    );
  }

  const { pairs, streamName, subjectName } = await teachOptions(ctx);
  const year = await activeYear(ctx.school.id);
  const mine = pairs.length ? await db.select().from(s.assignments).where(and(eq(s.assignments.schoolId, ctx.school.id), inArray(s.assignments.streamId, [...new Set(pairs.map((p) => p.streamId))])))
    .orderBy(desc(s.assignments.dueAt)).limit(100) : [];
  const visible = mine.filter((a) => pairs.some((p) => p.streamId === a.streamId && p.subjectId === a.subjectId));
  const ids = visible.map((a) => a.id);
  const handed = ids.length ? await db.select({ id: s.submissions.assignmentId, n: count() }).from(s.submissions).where(inArray(s.submissions.assignmentId, ids)).groupBy(s.submissions.assignmentId) : [];
  const marked = ids.length ? await db.select({ id: s.submissions.assignmentId, n: count() }).from(s.submissions).where(and(inArray(s.submissions.assignmentId, ids), isNotNull(s.submissions.markedAt))).groupBy(s.submissions.assignmentId) : [];
  const classSize = year && visible.length ? await db.select({ id: s.enrolments.streamId, n: count() }).from(s.enrolments).where(and(eq(s.enrolments.yearId, year.id), eq(s.enrolments.status, "active"), inArray(s.enrolments.streamId, [...new Set(visible.map((a) => a.streamId))]))).groupBy(s.enrolments.streamId) : [];
  const tomorrow = new Date(now.getTime() + 3 * 3600_000 + 86_400_000).toISOString().slice(0, 10) + "T17:00";

  return (
    <div className="space-y-6">
      <div><h1 className="h1">{t("Assignments")}</h1><p className="muted">{t("Set homework for the classes you teach. Students type their answers; file uploads are not switched on yet.")}</p></div>
      {pairs.length ? (
        <ActionForm action={setAssignment} resetOnSuccess className="card space-y-3">
          <h2 className="font-semibold">{t("Set an assignment")}</h2>
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="sm:col-span-2"><label className="label" htmlFor="pair">{t("Class and subject")}</label><select id="pair" name="pair" className="input" required>{pairs.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</select></div>
            <div><label className="label" htmlFor="dueAt">{t("Due (Kampala time)")}</label><input id="dueAt" name="dueAt" type="datetime-local" defaultValue={tomorrow} className="input" required /><FormFieldError name="dueAt" /></div>
            <div><label className="label" htmlFor="maxScore">{t("Marked out of")}</label><input id="maxScore" name="maxScore" type="number" min={1} max={100} defaultValue={10} className="input" /></div>
            <div className="sm:col-span-4"><label className="label" htmlFor="title">{t("Title")}</label><input id="title" name="title" className="input" required /><FormFieldError name="title" /></div>
            <div className="sm:col-span-4"><label className="label" htmlFor="instructions">{t("Instructions")}</label><textarea id="instructions" name="instructions" className="input min-h-28" required /><FormFieldError name="instructions" /></div>
            <div className="sm:col-span-4"><label className="label" htmlFor="rubric">{t("Rubric (optional, one criterion per line)")}</label>
              <textarea id="rubric" name="rubric" className="input min-h-20 font-mono text-xs" placeholder={"Spelling | Poor 0 | Fair 2 | Good 4\nArgument | Weak 1 | Clear 3 | Strong 6"} />
              <p className="text-xs text-stone-500">{t("Each line: the criterion, then each level and its points, separated by |. With a rubric, the mark is the total of the levels you pick, and \"Marked out of\" becomes the rubric's top total.")}</p>
              <FormFieldError name="rubric" /></div>
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="allowLate" defaultChecked />{" "}{t("Accept late work (marked as late)")}</label>
          <Submit>{t("Set assignment")}</Submit>
        </ActionForm>
      ) : <p className="card muted">{t("You have no classes assigned to teach.")}</p>}
      <div className="card overflow-x-auto p-0"><table className="table"><thead><tr><th>{t("Class · subject")}</th><th>{t("Assignment")}</th><th>{t("Due")}</th><th>{t("Handed in")}</th><th>{t("Marked")}</th></tr></thead>
        <tbody>{visible.map((a) => (
          <tr key={a.id}><td className="text-xs">{streamName(a.streamId)} · {subjectName(a.subjectId)}</td><td><Link className="text-brand-700 underline" href={`/assignments/${a.id}`}>{a.title}</Link></td><td className="text-xs">{when(a.dueAt, loc)}</td>
            <td>{handed.find((h) => h.id === a.id)?.n ?? 0} / {classSize.find((c) => c.id === a.streamId)?.n ?? 0}</td><td>{marked.find((h) => h.id === a.id)?.n ?? 0}</td></tr>
        ))}{!visible.length && <tr><td colSpan={5} className="muted text-center">{t("Nothing set yet.")}</td></tr>}</tbody></table></div>
    </div>
  );
}
