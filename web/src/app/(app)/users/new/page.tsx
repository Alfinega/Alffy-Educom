import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { and, asc, eq, isNull } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requireCtx } from "@/lib/auth";
import { activeYear, campusesOf, departmentsOf, streamsOf } from "@/lib/queries";
import { campusLimit } from "@/lib/campus-rules";
import { addableRoles, hodDepartments, isHodOnly, isSystemNewRole, NEW_ROLE_LABEL } from "@/lib/add-user-rules";
import { adderOf, studentStreamsInReach } from "@/lib/accounts";
import { OPERATOR_FUNCTIONS } from "@/lib/chain-rules";
import { ActionForm, Submit } from "@/components/action-form";
import { addStaffUser, addStudentSignIn, addStudentUser, addSystemUser } from "./actions";
import { ConsentPicks, ConsentSummary } from "@/components/consent-questions";
import { consentForm } from "@/lib/consents";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Add user") };
}

export default async function AddUser() {
  const { t } = await getT();
  const ctx = await requireCtx();
  const adder = adderOf(ctx);
  const roles = addableRoles(adder);
  if (!roles.length) redirect("/denied");
  const staffRoles = roles.filter((r) => r === "institution_admin" || r === "hod" || r === "staff");
  const systemRoles = roles.filter(isSystemNewRole);
  const canStudents = roles.includes("student");
  const consent = consentForm(t, ctx.school);
  const hodOnly = isHodOnly(adder);
  const myDepts = hodDepartments(adder);
  const limit = campusLimit(ctx.memberships, ctx.user.systemRole);

  const [campuses, departments, streams, reach, year] = await Promise.all([
    campusesOf(ctx.school.id), departmentsOf(ctx.school.id), streamsOf(ctx.school.id), studentStreamsInReach(ctx), activeYear(ctx.school.id),
  ]);
  const myCampuses = campuses.filter((c) => limit === null || limit.includes(c.id));
  const myStreams = streams.filter((x) => reach === null || reach.includes(x.id));
  const noLogin = canStudents && year && myStreams.length ? await db
    .select({ id: s.students.id, firstName: s.students.firstName, lastName: s.students.lastName, studentNo: s.students.studentNo, streamId: s.enrolments.streamId })
    .from(s.enrolments).innerJoin(s.students, eq(s.students.id, s.enrolments.studentId))
    .where(and(eq(s.enrolments.schoolId, ctx.school.id), eq(s.enrolments.yearId, year.id), eq(s.enrolments.status, "active"), isNull(s.students.userId)))
    .orderBy(asc(s.students.lastName), asc(s.students.firstName)).limit(1000) : [];
  const studentsNoLogin = noLogin.filter((x) => reach === null || reach.includes(x.streamId));
  const streamName = new Map(myStreams.map((x) => [x.id, `${x.level} ${x.name}${x.campus ? ` · ${x.campus}` : ""}`]));
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Kampala" });
  const scopeNote = hodOnly
    ? `As an HOD you can add staff to ${myDepts.join(", ") || "your department"} and students to any class you can see${limit ? " on your campus" : ""}.`
    : `You can add ${roles.map((r) => NEW_ROLE_LABEL[r]).join(", ")} accounts${systemRoles.length ? "" : ` in ${ctx.school.name}`}${limit ? `, on ${myCampuses.map((c) => c.name).join(", ")}` : ""}.`;

  return (
    <div className="space-y-6">
      <Link href="/users" className="text-sm text-stone-500">{t("← Users")}</Link>
      <div>
        <h1 className="h1">{t("Add user")}</h1>
        <p className="muted">{scopeNote}{" "}{t("You can only add roles below your own level. Each new account gets a temporary password shown once, which they change at first sign-in, and the audit log records who added it.")}</p>
      </div>

      {staffRoles.length > 0 && (
        <section className="card space-y-4">
          <h2 className="h2">{t("Staff account")}</h2>
          <ActionForm action={addStaffUser} resetOnSuccess className="grid gap-3 sm:grid-cols-3">
            <div><label className="label">{t("Full name")}</label><input name="name" className="input" required maxLength={120} /></div>
            <div><label className="label">{t("Email (their sign-in)")}</label><input name="email" type="email" className="input" required autoComplete="off" /></div>
            <div><label className="label">{t("Phone (optional)")}</label><input name="phone" className="input" placeholder="0772 123456" /></div>
            <div><label className="label">{t("Role")}</label><select name="role" className="input">{staffRoles.map((r) => <option key={r} value={r}>{NEW_ROLE_LABEL[r]}</option>)}</select></div>
            {hodOnly ? (
              <div><label className="label">{t("Department")}</label><select name="department" className="input" required>{myDepts.map((d) => <option key={d} value={d}>{d}</option>)}</select></div>
            ) : (
              <div><label className="label">{t("Department")}</label><input name="department" className="input" list="add-dept-list" placeholder={t("Sciences, Finance…")} /><datalist id="add-dept-list">{departments.map((d) => <option key={d.id} value={d.name} />)}</datalist></div>
            )}
            {myCampuses.length > 1 && (
              <div><label className="label">{t("Campus")}</label><select name="campusId" className="input">{limit === null && <option value="">{t("Every campus")}</option>}{myCampuses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
            )}
            {!hodOnly && <label className="flex items-center gap-2 self-end text-sm"><input type="checkbox" name="finance" />{" "}{t("Finance access (bursar or finance officer)")}</label>}
            <div className="sm:col-span-3"><Submit>{t("Add staff account")}</Submit></div>
          </ActionForm>
          <p className="muted">{t("If the email already has an EDUCOM account, it is linked to this school and keeps its password.")}</p>
        </section>
      )}

      {canStudents && (
        <section className="card space-y-4">
          <h2 className="h2">{t("Student account")}</h2>
          {!year ? <p className="muted">{t("Set an active academic year in Settings before adding students.")}</p> : !myStreams.length ? <p className="muted">{t("There are no classes you can add students to yet.")}</p> : (
            <>
              <h3 className="font-medium">{t("Enrol a new student")}</h3>
              <ActionForm action={addStudentUser} resetOnSuccess className="grid gap-3 sm:grid-cols-3">
                <div><label className="label">{t("First name")}</label><input name="firstName" className="input" required /></div>
                <div><label className="label">{t("Last name")}</label><input name="lastName" className="input" required /></div>
                <div><label className="label">{t("Gender")}</label><select name="gender" className="input"><option value="female">{t("Female")}</option><option value="male">{t("Male")}</option></select></div>
                <div><label className="label">{t("Date of birth")}</label><input name="dateOfBirth" type="date" className="input" required /></div>
                <div><label className="label">{t("Nationality")}</label><input name="nationality" className="input" defaultValue="Ugandan" required /></div>
                <div><label className="label">{t("Class and stream")}</label><select name="streamId" className="input" required>{myStreams.map((x) => <option key={x.id} value={x.id}>{streamName.get(x.id)}</option>)}</select></div>
                <div><label className="label">{t("Day or boarding")}</label><select name="studentType" className="input"><option value="day">{t("Day")}</option><option value="boarding">{t("Boarding")}</option></select></div>
                <div><label className="label">{t("Admitted on")}</label><input name="admittedOn" type="date" className="input" defaultValue={today} required /></div>
                <div><label className="label">{t("Student's email for sign-in (optional)")}</label><input name="email" type="email" className="input" autoComplete="off" /></div>
                <div><label className="label">{t("Parent or guardian")}</label><input name="guardianName" className="input" required /></div>
                <div><label className="label">{t("Relationship")}</label><input name="guardianRelationship" className="input" placeholder={t("Mother, Father, Aunt…")} required /></div>
                <div><label className="label">{t("Guardian phone")}</label><input name="guardianPhone" className="input" placeholder="0772 123456" required /></div>
                <div><label className="label">{t("Guardian email (optional)")}</label><input name="guardianEmail" type="email" className="input" /></div>
                <div className="space-y-3 sm:col-span-3">
                  <ConsentSummary form={consent} />
                  <p className="text-sm">{t("Read the summary and the questions to the parent, or use the form they signed. Write down only what they answered, and leave the rest.")}</p>
                  <ConsentPicks form={consent} idPrefix="add" blank />
                  <div className="max-w-sm"><label className="label" htmlFor="consentBy">{t("Answered by (parent or guardian)")}</label><input id="consentBy" name="consentBy" className="input" maxLength={120} /></div>
                </div>
                <div className="sm:col-span-3"><Submit>{t("Enrol and add student")}</Submit></div>
              </ActionForm>
              <p className="muted">{t("Fees start as standard. Use the full enrolment form on the Students page for health, transport and fee details.")}</p>

              <h3 className="font-medium">{t("Give an enrolled student a sign-in")}</h3>
              {studentsNoLogin.length ? (
                <ActionForm action={addStudentSignIn} resetOnSuccess className="grid gap-3 sm:grid-cols-3">
                  <div className="sm:col-span-2"><label className="label">{t("Student")}</label><select name="studentId" className="input" required>{studentsNoLogin.map((x) => <option key={x.id} value={x.id}>{x.lastName} {x.firstName} · {x.studentNo} · {streamName.get(x.streamId)}</option>)}</select></div>
                  <div><label className="label">{t("Student's email for sign-in")}</label><input name="email" type="email" className="input" required autoComplete="off" /></div>
                  <div className="sm:col-span-3"><Submit className="btn-secondary">{t("Give sign-in")}</Submit></div>
                </ActionForm>
              ) : <p className="muted">{t("Every student in your classes already has a sign-in.")}</p>}
            </>
          )}
        </section>
      )}

      {systemRoles.length > 0 && (
        <section className="card space-y-4">
          <h2 className="h2">{t("EDUCOM platform account")}</h2>
          <ActionForm action={addSystemUser} resetOnSuccess className="grid gap-3 sm:grid-cols-3">
            <div><label className="label">{t("Full name")}</label><input name="name" className="input" required maxLength={120} /></div>
            <div><label className="label">{t("Email (their sign-in)")}</label><input name="email" type="email" className="input" required autoComplete="off" /></div>
            <div><label className="label">{t("Platform role")}</label><select name="role" className="input">{systemRoles.map((r) => <option key={r} value={r}>{NEW_ROLE_LABEL[r]}</option>)}</select></div>
            <div><label className="label">{t("Operator's job (System Operators only)")}</label><select name="systemFunction" className="input"><option value="">—</option>{Object.entries(OPERATOR_FUNCTIONS).map(([k, f]) => <option key={k} value={k}>{f.label}</option>)}</select></div>
            <div className="sm:col-span-3"><Submit>{t("Add platform account")}</Submit></div>
          </ActionForm>
          <p className="muted">{t("Platform accounts work across every school. System Masters and Admins must set up two-step sign-in before they can use EDUCOM.")}</p>
        </section>
      )}
    </div>
  );
}
