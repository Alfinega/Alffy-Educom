import type { Metadata } from "next";
import Link from "next/link";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { activeYear, streamLabel, streamsOf, visibleStreamIds } from "@/lib/queries";
import { openStarting } from "@/lib/pii";
import { signInName } from "@/lib/student-login-rules";
import { PrintButton } from "@/components/print-button";
import { QuickForm } from "@/components/quick-form";
import { makeMissingLogins } from "../[id]/biodata/login-actions";
import { fill } from "@/lib/i18n-dict";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Student logins") };
}

/** A class list of usernames and starting passwords to print and hand out (C-EDU-052). */
export default async function StudentLogins({ searchParams }: { searchParams: Promise<{ stream?: string }> }) {
  const { t } = await getT();
  const ctx = await requirePage("students.manage");
  const sp = await searchParams;
  const [year, all, visible] = await Promise.all([activeYear(ctx.school.id), streamsOf(ctx.school.id), visibleStreamIds(ctx)]);
  const streams = visible ? all.filter((x) => visible.includes(x.id)) : all;
  const stream = streams.find((x) => x.id === sp.stream) ?? null;
  const missing = (await db.select({ id: s.students.id }).from(s.students).where(and(eq(s.students.schoolId, ctx.school.id), isNull(s.students.userId), isNull(s.students.deletedAt), inArray(s.students.status, ["active", "consent_given", "suspended", "pending"])))).length;
  const rows = stream && year ? await db.select({ st: s.students, u: s.users }).from(s.enrolments)
    .innerJoin(s.students, eq(s.students.id, s.enrolments.studentId)).leftJoin(s.users, eq(s.users.id, s.students.userId))
    .where(and(eq(s.enrolments.streamId, stream.id), eq(s.enrolments.yearId, year.id), eq(s.enrolments.status, "active")))
    .orderBy(asc(s.students.lastName), asc(s.students.firstName)) : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div><h1 className="h1">{t("Student logins")}</h1><p className="muted">{t("Every student gets a login when they are added. Print a class list of usernames and starting passwords to hand out; each student chooses their own password at first sign-in, and theirs then stops showing here.")}</p></div>
        <Link href="/students" className="btn-secondary btn-sm">{t("Back to students")}</Link>
      </div>
      {missing > 0 && !visible && (
        <div className="card flex flex-wrap items-center justify-between gap-3 print:hidden">
          <p className="text-sm"><b>{missing} student{missing === 1 ? "" : "s"}</b>{" "}{t("added before this change")}{" "}{missing === 1 ? "has" : "have"}{" "}{t("no login yet.")}</p>
          <QuickForm action={makeMissingLogins} fields={[]} submit={fill(t("Make %s"), missing === 1 ? "the login" : `${missing} logins`)} />
        </div>
      )}
      <form className="flex flex-wrap items-end gap-2 print:hidden">
        <div><label className="label" htmlFor="stream">{t("Class")}</label>
          <select id="stream" name="stream" defaultValue={stream?.id ?? ""} className="input w-auto">
            <option value="">{t("Choose a class…")}</option>
            {streams.map((x) => <option key={x.id} value={x.id}>{streamLabel(x)}</option>)}
          </select></div>
        <button className="btn-secondary">{t("Show")}</button>
        {stream && <PrintButton />}
      </form>
      {stream && (
        <div className="card p-0">
          <h2 className="h2 px-4 pt-4">{ctx.school.name} · {streamLabel(stream)}{" "}{t("· sign in at educom.alfinega.com")}</h2>
          <table className="table mt-2"><thead><tr><th>{t("Student")}</th><th>{t("Admission no.")}</th><th>{t("Username")}</th><th>{t("Starting password")}</th></tr></thead>
            <tbody>{rows.map(({ st, u }) => {
              const pw = u?.mustChangePassword ? openStarting(u.startingPassword) : null;
              return (
                <tr key={st.id}><td>{st.lastName} {st.firstName}</td><td className="font-mono text-xs">{st.admissionNo}</td>
                  <td className="font-mono">{u ? signInName(u) : t("No login yet")}</td>
                  <td className="font-mono">{pw ?? (u ? (u.mustChangePassword ? t("Ask the office for a new one") : t("Already chosen by the student")) : "")}</td></tr>
              );
            })}</tbody></table>
          {!rows.length && <p className="muted p-4">{t("No students in this class this year.")}</p>}
        </div>
      )}
    </div>
  );
}
