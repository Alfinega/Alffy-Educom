import "server-only";
import { and, asc, eq, gte, inArray, isNull } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { activeYear, streamLabel, streamsOf, termsOf } from "./queries";

/* A copy of the school's own records as an Excel workbook (C-EDU-040), for the school to keep or move. National ID numbers
   and medical records are left out: they stay sealed in EDUCOM and are given only on a data protection request. */

type Cell = string | number | null;
const d = (v: Date | string | null | undefined) => (v == null ? null : typeof v === "string" ? v : v.toLocaleString("sv-SE", { timeZone: "Africa/Kampala" }));
const yes = (v: boolean | null | undefined) => (v == null ? null : v ? "Yes" : "No");

export async function schoolExport(school: { id: string; name: string; code: string; currency?: string }) {
  const cur = school.currency ?? "UGX";
  const [students, guardians, links, enrol, staff, invoices, terms, streams, year, campuses, subjects] = await Promise.all([
    db.select().from(s.students).where(and(eq(s.students.schoolId, school.id), isNull(s.students.deletedAt))).orderBy(asc(s.students.lastName), asc(s.students.firstName)),
    db.select().from(s.guardians).where(eq(s.guardians.schoolId, school.id)).orderBy(asc(s.guardians.name)),
    db.select({ l: s.studentGuardians }).from(s.studentGuardians).innerJoin(s.students, eq(s.students.id, s.studentGuardians.studentId)).where(eq(s.students.schoolId, school.id)),
    db.select().from(s.enrolments).where(eq(s.enrolments.schoolId, school.id)),
    db.select({ u: s.users, m: s.memberships }).from(s.memberships).innerJoin(s.users, eq(s.users.id, s.memberships.userId))
      .where(and(eq(s.memberships.schoolId, school.id), inArray(s.memberships.role, ["institution_admin", "hod", "staff"]))).orderBy(asc(s.users.name)),
    db.select().from(s.invoices).where(eq(s.invoices.schoolId, school.id)).orderBy(asc(s.invoices.number)),
    termsOf(school.id), streamsOf(school.id), activeYear(school.id),
    db.select().from(s.campuses).where(eq(s.campuses.schoolId, school.id)),
    db.select().from(s.subjects).where(eq(s.subjects.schoolId, school.id)),
  ]);
  const [payments, results, attendance] = await Promise.all([
    db.select().from(s.payments).where(eq(s.payments.schoolId, school.id)).orderBy(asc(s.payments.createdAt)),
    db.select().from(s.assessments).where(and(eq(s.assessments.schoolId, school.id), eq(s.assessments.status, "published"))),
    year ? db.select().from(s.attendance).where(and(eq(s.attendance.schoolId, school.id), gte(s.attendance.date, year.startsOn))).orderBy(asc(s.attendance.date)) : Promise.resolve([]),
  ]);
  const no = new Map(students.map((x) => [x.id, x.studentNo]));
  const term = new Map(terms.map((t) => [t.id, t]));
  const stream = new Map(streams.map((x) => [x.id, streamLabel(x)]));
  const subject = new Map(subjects.map((x) => [x.id, x.name]));
  const campus = new Map(campuses.map((x) => [x.id, x.name]));
  const invNo = new Map(invoices.map((x) => [x.id, x.number]));
  const yearName = new Map(terms.map((t) => [t.yearId, t.year]));

  const sheets: { name: string; rows: Cell[][] }[] = [
    { name: "About", rows: [
      ["About this file"],
      [`${school.name} (${school.code}): a copy of the school's records in EDUCOM, made ${d(new Date())} Kampala time.`],
      ["National ID numbers and medical records are not in this file. They stay encrypted in EDUCOM; ask EDUCOM through a data protection request if you need them."],
      ["Results are published results only. Attendance is for the current academic year."],
      ["This file holds personal data covered by Uganda's Data Protection and Privacy Act 2019. Keep it safe and delete it when you no longer need it."],
    ] },
    { name: "Students", rows: [
      ["Student no", "Admission no", "First name", "Last name", "Other names", "Gender", "Date of birth", "Nationality", "LIN", "UNEB index no", "Phone", "School email", "Status", "Day or boarding", "House", "Previous school", "Transport", "Fee plan", "Scholarship %", "Payment frequency", "Enrolment consent", "Data consent", "Media consent", "Cross-border consent", "Health details consent", "Chat and live classes consent", "Consent given by", "Added"],
      ...students.map((x) => [x.studentNo, x.admissionNo, x.firstName, x.lastName, x.otherNames, x.gender, x.dateOfBirth, x.nationality, x.lin, x.unebIndexNo, x.phone, x.schoolEmail, x.status, x.studentType, x.house, x.previousSchool,
        x.logistics.transport ?? null, x.logistics.feePlan ?? null, x.logistics.scholarshipPct ?? null, x.logistics.paymentFrequency ?? null,
        yes(x.consents?.enrolment), yes(x.consents?.dataPrivacy), yes(x.consents?.media), yes(x.consents?.crossBorderStorage), yes(x.consents?.healthDetails), yes(x.consents?.chatClasses), x.consents?.givenBy ?? null, d(x.createdAt)]),
    ] },
    { name: "Guardians", rows: [
      ["Name", "Relationship", "Occupation", "Phone", "Email", "Children (student no)", "Pays fees for"],
      ...guardians.map((g) => { const mine = links.filter((l) => l.l.guardianId === g.id); return [g.name, g.relationship, g.occupation, g.phone, g.email,
        mine.map((l) => no.get(l.l.studentId)).filter(Boolean).join(", "), mine.filter((l) => l.l.isPrimaryFeePayer).map((l) => no.get(l.l.studentId)).filter(Boolean).join(", ")]; }),
    ] },
    { name: "Classes", rows: [
      ["Year", "Student no", "Class", "Admitted on", "Status"],
      ...enrol.map((e) => [yearName.get(e.yearId) ?? null, no.get(e.studentId) ?? null, stream.get(e.streamId) ?? null, e.admittedOn, e.status]),
    ] },
    { name: "Staff", rows: [
      ["Name", "Email", "Phone", "Role", "Department", "Campus"],
      ...staff.map(({ u, m }) => [u.name, u.email, u.phone, m.role, m.department, m.campusId ? campus.get(m.campusId) ?? null : "All campuses"]),
    ] },
    { name: "Invoices", rows: [
      ["Invoice no", "Student no", "Term", "Year", `Amount (${cur})`, `Discount (${cur})`, "Due", "Status", "Items"],
      ...invoices.map((i) => [i.number, no.get(i.studentId) ?? null, term.get(i.termId)?.name ?? null, term.get(i.termId)?.year ?? null, Number(i.amount), Number(i.discount), i.dueOn, i.status, i.lines.map((l) => `${l.name} ${l.amount}`).join("; ")]),
    ] },
    { name: "Payments", rows: [
      ["Invoice no", `Amount (${cur})`, "Method", "Receipt no", "Status", "Cleared", "Recorded"],
      ...payments.map((p) => [invNo.get(p.invoiceId) ?? null, Number(p.amount), p.method, p.receiptNo, p.status, d(p.clearedAt), d(p.createdAt)]),
    ] },
    { name: "Results", rows: [
      ["Year", "Term", "Student no", "Subject", "Coursework", "Exam", "Total", "Grade"],
      ...results.map((r) => [term.get(r.termId)?.year ?? null, term.get(r.termId)?.name ?? null, no.get(r.studentId) ?? null, subject.get(r.subjectId) ?? null, r.coursework == null ? null : Number(r.coursework), r.exam == null ? null : Number(r.exam), r.total == null ? null : Number(r.total), r.grade]),
    ] },
    { name: "Attendance", rows: [
      ["Date", "Student no", "Class", "Status", "Note"],
      ...attendance.map((a) => [a.date, no.get(a.studentId) ?? null, stream.get(a.streamId) ?? null, a.status, a.note]),
    ] },
  ];
  // Test marks behind the coursework figure (C-EDU-122), for schools that use tests. Published results only, like the Results sheet.
  const published = new Set(results.map((r) => `${r.termId}:${r.subjectId}:${r.studentId}`));
  const tests = (await db.select({ t: s.classTests, m: s.classTestMarks }).from(s.classTestMarks).innerJoin(s.classTests, eq(s.classTests.id, s.classTestMarks.testId))
    .where(eq(s.classTests.schoolId, school.id)).orderBy(asc(s.classTests.termId), asc(s.classTests.sort))).filter(({ t, m }) => published.has(`${t.termId}:${t.subjectId}:${m.studentId}`));
  if (tests.length) sheets.splice(sheets.length - 1, 0, { name: "Tests", rows: [
    ["Year", "Term", "Student no", "Subject", "Test", "Mark", "Out of", "Weight", "Date"],
    ...tests.map(({ t, m }) => [term.get(t.termId)?.year ?? null, term.get(t.termId)?.name ?? null, no.get(m.studentId) ?? null, subject.get(t.subjectId) ?? null, t.name, Number(m.mark), t.maxMark, t.weight, t.takenOn]),
  ] });
  return { sheets, learners: students.length, people: students.length + guardians.length + staff.length };
}
