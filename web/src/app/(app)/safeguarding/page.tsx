import type { Metadata } from "next";
import { valueLabel } from "@/lib/i18n-format";
import { KeyAdmin } from "@/components/chat-keys";
import Link from "next/link";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { myStudents } from "@/lib/queries";
import { CASE_CATEGORIES } from "@/lib/safeguarding";
import { ActionForm, FormFieldError, Submit } from "@/components/action-form";
import { flagConcern, reportConcern, testFilter } from "./actions";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Safeguarding") };
}
const when = (d: Date | null) => d ? d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" }) : "";
const SEV: Record<string, string> = { urgent: "bg-red-100 text-red-800", high: "bg-amber-100 text-amber-800", normal: "" };
const STATUS: Record<string, string> = { open: "Open", in_progress: "In progress", closed: "Closed" };
const cats = Object.entries(CASE_CATEGORIES);

export default async function Safeguarding() {
  const { t } = await getT();
  const ctx = await requirePage("safeguarding.manage", "safeguarding.flag", "safeguarding.report");
  const manage = ctx.perms.has("safeguarding.manage");
  const flag = ctx.perms.has("safeguarding.flag");

  if (!manage && !flag) {
    // Students and parents: report a concern, see that it was received.
    const kids = await myStudents(ctx.school.id, ctx.user.id);
    const mine = await db.select().from(s.safeguardingCases).where(and(eq(s.safeguardingCases.schoolId, ctx.school.id), eq(s.safeguardingCases.raisedBy, ctx.user.id))).orderBy(desc(s.safeguardingCases.createdAt));
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <div><h1 className="h1">{t("Report a concern")}</h1><p className="muted">{t("If something is worrying you, at school or online, tell us here. It goes straight to the school's safeguarding lead, nobody else. You won't get into trouble for reporting.")}</p></div>
        <p className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{t("If someone is in danger right now, call")}{" "}<b>999</b>{" "}{t("or the free Uganda Child Helpline")}{" "}<b>116</b>.</p>
        <ActionForm action={reportConcern} resetOnSuccess className="card space-y-3">
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <div><label className="label" htmlFor="category">{t("What is it about?")}</label><select id="category" name="category" className="input">{cats.filter(([k]) => k !== "threat").map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
              {kids.length > 1 && <div><label className="label" htmlFor="about">{t("Which child?")}</label><select id="about" name="about" className="input">{kids.map((k) => <option key={k.id} value={k.id}>{k.firstName} {k.lastName}</option>)}</select></div>}
            </div>
            <div><label className="label" htmlFor="summary">{t("What happened?")}</label><textarea id="summary" name="summary" className="input min-h-32" required /><FormFieldError name="summary" /></div>
            <Submit>{t("Send to the safeguarding lead")}</Submit>
          </>
        </ActionForm>
        {mine.length > 0 && <section className="card text-sm"><h2 className="mb-2 font-semibold">{t("Your reports")}</h2>{mine.map((c) => <p key={c.id}>{when(c.createdAt)} · {t(CASE_CATEGORIES[c.category as keyof typeof CASE_CATEGORIES] ?? c.category)} · <b>{c.status === "closed" ? t("Dealt with") : t("Received, being looked at")}</b></p>)}</section>}
      </div>
    );
  }

  const students = await db.select({ id: s.students.id, first: s.students.firstName, last: s.students.lastName, no: s.students.studentNo }).from(s.students)
    .where(and(eq(s.students.schoolId, ctx.school.id), eq(s.students.status, "active"))).orderBy(asc(s.students.firstName));
  const cases = await db.select({ c: s.safeguardingCases, first: s.students.firstName, last: s.students.lastName, raisedBy: s.users.name }).from(s.safeguardingCases)
    .leftJoin(s.students, eq(s.students.id, s.safeguardingCases.studentId)).leftJoin(s.users, eq(s.users.id, s.safeguardingCases.raisedBy))
    .where(and(eq(s.safeguardingCases.schoolId, ctx.school.id), manage ? undefined : eq(s.safeguardingCases.raisedBy, ctx.user.id)))
    .orderBy(sql`case ${s.safeguardingCases.status} when 'open' then 0 when 'in_progress' then 1 else 2 end`, sql`case ${s.safeguardingCases.severity} when 'urgent' then 0 when 'high' then 1 else 2 end`, desc(s.safeguardingCases.createdAt));
  const events = manage ? await db.select({ e: s.moderationEvents, who: s.users.name }).from(s.moderationEvents).leftJoin(s.users, eq(s.users.id, s.moderationEvents.userId))
    .where(eq(s.moderationEvents.schoolId, ctx.school.id)).orderBy(desc(s.moderationEvents.createdAt)).limit(20) : [];

  return (
    <div className="space-y-6">
      <div><h1 className="h1">{t("Safeguarding")}</h1><p className="muted">{manage ? t("Cases are visible only to the Institution Admin and safeguarding leads. Opening a case is logged.") : t("Flag a concern about a student. You'll see the cases you raised, not their details.")}</p></div>
      {manage && <details className="card"><summary className="cursor-pointer font-semibold">{t("Encrypted chat key")}</summary>
        <p className="muted my-2 text-sm">{t("Every chat is also locked to this key so a lead can open it during a case, with a second lead's approval. Each lead holds their own copy, opened with their own chat passcode. Keep at least two holders so the school never loses it.")}</p>
        <KeyAdmin scope="school" /></details>}

      {flag && (
        <ActionForm action={flagConcern} resetOnSuccess className="card space-y-3 border-red-200">
          <>
            <h2 className="font-semibold">{t("Flag a concern (Child Safety Override)")}</h2>
            <div className="grid gap-3 sm:grid-cols-3">
              <div><label className="label" htmlFor="studentId">{t("Student")}</label><select id="studentId" name="studentId" className="input" required defaultValue=""><option value="">{t("Choose…")}</option>{students.map((x) => <option key={x.id} value={x.id}>{x.first} {x.last} ({x.no})</option>)}</select><FormFieldError name="studentId" /></div>
              <div><label className="label" htmlFor="category">{t("Concern")}</label><select id="category" name="category" className="input">{cats.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
              <div><label className="label" htmlFor="severity">{t("How urgent")}</label><select id="severity" name="severity" className="input"><option value="urgent">{t("Urgent: the child may be at risk now")}</option><option value="high">{t("High: needs action today")}</option><option value="normal">{t("Normal: keep an eye on it")}</option></select></div>
            </div>
            <div><label className="label" htmlFor="summary">{t("What you saw or heard, in the child's words where you can")}</label><textarea id="summary" name="summary" className="input min-h-28" required /><FormFieldError name="summary" /></div>
            <Submit className="btn bg-red-600 hover:bg-red-700">{t("Flag now")}</Submit>
          </>
        </ActionForm>
      )}

      <section className="card overflow-x-auto p-0">
        <table className="table"><thead><tr><th>{t("Raised")}</th><th>{t("Student")}</th><th>{t("Concern")}</th><th>{t("Urgency")}</th><th>{t("Source")}</th><th>{t("Status")}</th><th></th></tr></thead>
          <tbody>{cases.map(({ c, first, last, raisedBy }) => (
            <tr key={c.id}><td className="text-xs">{when(c.createdAt)}<div className="text-stone-500">{raisedBy ?? t("Content filter")}</div></td><td>{first ? `${first} ${last}` : "—"}</td>
              <td>{t(CASE_CATEGORIES[c.category as keyof typeof CASE_CATEGORIES] ?? c.category)}</td><td><span className={`badge ${SEV[c.severity]}`}>{t(valueLabel(c.severity))}</span></td>
              <td className="text-xs">{t({ staff: "Staff flag", report: "Report", filter: "Filter" }[c.source] ?? c.source)}</td><td>{t(STATUS[c.status])}</td>
              <td>{manage && <Link href={`/safeguarding/${c.id}`} className="btn-secondary btn-sm">{t("Open")}</Link>}</td></tr>
          ))}{!cases.length && <tr><td colSpan={7} className="muted text-center">{t("No cases.")}</td></tr>}</tbody></table>
      </section>

      {manage && (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="card">
            <h2 className="mb-2 font-semibold">{t("Content filter: recent catches")}</h2>
            {!events.length && <p className="muted text-sm">{t("Nothing caught yet.")}</p>}
            {events.map(({ e, who }) => <div key={e.id} className="border-b border-stone-100 py-1.5 text-xs last:border-0"><span className="badge">{e.action}</span> {e.categories.join(", ")} · {e.context} by {who ?? "?"} · {when(e.createdAt)}<div className="truncate text-stone-500">{e.excerpt}</div></div>)}
          </section>
          <ActionForm action={testFilter} className="card space-y-2">
            <h2 className="font-semibold">{t("Test the filter")}</h2>
            <p className="muted text-xs">{t("Nothing you type here is saved or reported.")}</p>
            <textarea name="text" className="input min-h-20" required />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="minor" defaultChecked />{" "}{t("Written by a student (under 18)")}</label>
            <Submit className="btn-secondary">{t("Check")}</Submit>
          </ActionForm>
        </div>
      )}
    </div>
  );
}
