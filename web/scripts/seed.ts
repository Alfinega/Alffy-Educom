/**
 * Demo data for a fictional Ugandan school. Run: npm run db:seed
 * Safe to re-run: it stops if the demo school already exists.
 */
import { eq } from "drizzle-orm";
import { db, schema as s } from "../src/db";
import { hashPassword } from "../src/lib/password";
import { defaultSettings, weightedTotal, gradeFor } from "../src/lib/grading";
import { generateInvoices, recordPayment, clearPayment } from "../src/lib/fees";

const DEMO_PASSWORD = process.env.SEED_PASSWORD ?? "Educom-demo-2026";

async function main() {
  const existing = await db.query.schools.findFirst({ where: eq(s.schools.code, "DEMO-UG-001") });
  if (existing) {
    console.log("Demo school already seeded.");
    return;
  }
  const pw = await hashPassword(DEMO_PASSWORD);

  const [school] = await db.insert(s.schools).values({
    name: "Mutundwe Hill School (demo)", code: "DEMO-UG-001", country: "UG", currency: "UGX",
    motto: "Learning for life", address: "Kampala, Uganda", phone: "+256700000000", email: "office@example.org",
    settings: defaultSettings,
  }).returning();

  const [mainCampus] = await db.insert(s.campuses).values({ schoolId: school.id, name: "Main campus", code: "MAIN", address: school.address, phone: school.phone, isMain: true }).returning();

  const mkUser = async (email: string, name: string, extra: Partial<typeof s.users.$inferInsert> = {}) => {
    const [u] = await db.insert(s.users).values({ email, name, ...extra }).returning();
    // Better Auth email + password login
    await db.insert(s.accounts).values({ id: crypto.randomUUID(), accountId: u.id, providerId: "credential", userId: u.id, password: pw });
    return u;
  };
  const member = (userId: string, role: typeof s.memberships.$inferInsert["role"], department?: string, attributes = {}) =>
    db.insert(s.memberships).values({ userId, schoolId: school.id, role, department, attributes }).returning().then((r) => r[0]);

  const admin = await mkUser("admin@demo.educom.test", "Grace Namugga");
  await member(admin.id, "institution_admin");
  const bursar = await mkUser("bursar@demo.educom.test", "Peter Okello");
  await member(bursar.id, "hod", "Finance");
  const hod = await mkUser("hod.sciences@demo.educom.test", "Dr. Sarah Achieng");
  const hodM = await member(hod.id, "hod", "Sciences");
  const teacher = await mkUser("teacher@demo.educom.test", "John Mukasa");
  const teacherM = await member(teacher.id, "staff", "Languages");
  const parentUser = await mkUser("parent@demo.educom.test", "Rose Nakato", { phone: "+256772000001" });
  await member(parentUser.id, "parent");
  await mkUser("sysadmin@educom.test", "EDUCOM Support", { systemRole: "system_admin" });

  // Academic years and terms (Uganda: three terms, Feb–Dec)
  const [y2026] = await db.insert(s.academicYears).values({ schoolId: school.id, name: "2026", startsOn: "2026-02-02", endsOn: "2026-12-04", isActive: true }).returning();
  const [y2027] = await db.insert(s.academicYears).values({ schoolId: school.id, name: "2027", startsOn: "2027-02-01", endsOn: "2027-12-03", isActive: false }).returning();
  const termRows = await db.insert(s.terms).values([
    { schoolId: school.id, yearId: y2026.id, name: "Term 1", number: 1, startsOn: "2026-02-02", endsOn: "2026-05-01" },
    { schoolId: school.id, yearId: y2026.id, name: "Term 2", number: 2, startsOn: "2026-05-25", endsOn: "2026-08-21" },
    { schoolId: school.id, yearId: y2026.id, name: "Term 3", number: 3, startsOn: "2026-09-14", endsOn: "2026-12-04" },
    { schoolId: school.id, yearId: y2027.id, name: "Term 1", number: 1, startsOn: "2027-02-01", endsOn: "2027-04-30" },
  ]).returning();
  const term3 = termRows[2];

  // Levels: Nursery, P1–P7 (PLE), S1–S4 (UCE), S5–S6 (UACE)
  const levelDefs: { stage: typeof s.levels.$inferInsert["stage"]; name: string; isFinal?: boolean }[] = [
    { stage: "nursery", name: "Baby Class" }, { stage: "nursery", name: "Middle Class" }, { stage: "nursery", name: "Top Class" },
    ...[1, 2, 3, 4, 5, 6, 7].map((n) => ({ stage: "primary" as const, name: `P${n}` })),
    ...[1, 2, 3, 4].map((n) => ({ stage: "lower_secondary" as const, name: `S${n}` })),
    { stage: "upper_secondary", name: "S5" }, { stage: "upper_secondary", name: "S6", isFinal: true },
  ];
  const levelRows = await db.insert(s.levels).values(levelDefs.map((l, i) => ({ schoolId: school.id, stage: l.stage, name: l.name, sortOrder: i + 1, isFinal: !!l.isFinal }))).returning();
  const streamRows = await db.insert(s.streams).values(levelRows.map((l) => ({ schoolId: school.id, levelId: l.id, campusId: mainCampus.id, name: "A", capacity: 45 }))).returning();
  const s4 = levelRows.find((l) => l.name === "S4")!;
  const s4a = streamRows.find((x) => x.levelId === s4.id)!;

  const sec = ["lower_secondary", "upper_secondary"] as ("lower_secondary" | "upper_secondary")[];
  const subjectRows = await db.insert(s.subjects).values([
    { name: "English Language", code: "ENG", department: "Languages", category: "core" as const, weight: "1" },
    { name: "Mathematics", code: "MTC", department: "Sciences", category: "core" as const, weight: "1" },
    { name: "Integrated Science", code: "SCI", department: "Sciences", category: "core" as const, stages: ["primary" as const] },
    { name: "Social Studies", code: "SST", department: "Humanities", category: "core" as const, stages: ["primary" as const] },
    { name: "Biology", code: "BIO", department: "Sciences", category: "core" as const, stages: sec },
    { name: "Chemistry", code: "CHE", department: "Sciences", category: "core" as const, stages: sec },
    { name: "Physics", code: "PHY", department: "Sciences", category: "core" as const, stages: sec },
    { name: "History", code: "HIS", department: "Humanities", category: "elective" as const, stages: sec },
    { name: "Geography", code: "GEO", department: "Humanities", category: "elective" as const, stages: sec },
    { name: "Physical Education", code: "PE", department: "Sports", category: "extra" as const, weight: "0.5" },
  ].map((x) => ({ schoolId: school.id, weight: "1", stages: [], ...x }))).returning();
  const eng = subjectRows.find((x) => x.code === "ENG")!;

  await db.insert(s.teachingAssignments).values([
    { membershipId: teacherM.id, streamId: s4a.id, subjectId: eng.id },
    ...subjectRows.filter((x) => x.department === "Sciences").map((x) => ({ membershipId: hodM.id, streamId: s4a.id, subjectId: x.id })),
  ]);

  // Students in S4 A with guardians and Term 3 scores
  const names = [
    ["Aisha", "Nansubuga", "female"], ["Brian", "Ssempijja", "male"], ["Clare", "Atim", "female"], ["David", "Kato", "male"],
    ["Esther", "Nakato", "female"], ["Felix", "Opio", "male"], ["Gloria", "Namutebi", "female"], ["Henry", "Mugisha", "male"],
    ["Irene", "Akello", "female"], ["Joseph", "Wasswa", "male"], ["Kevin", "Tumusiime", "male"], ["Lillian", "Babirye", "female"],
  ] as const;
  const rnd = mulberry32(42);
  const s4Subjects = subjectRows.filter((x) => x.stages.length === 0 || x.stages.includes("lower_secondary"));
  for (const [i, [first, last, gender]] of names.entries()) {
    const no = String(i + 1).padStart(4, "0");
    const [stu] = await db.insert(s.students).values({
      schoolId: school.id, studentNo: `STU-2026-${no}`, admissionNo: `ADM/2023/${no}`, firstName: first, lastName: last, gender,
      dateOfBirth: `2009-0${(i % 9) + 1}-1${i % 9}`, nationality: "Ugandan", status: "active",
      studentType: i % 3 === 0 ? "boarding" : "day", house: defaultSettings.houses[i % 4],
      logistics: { transport: "none", feePlan: "standard", scholarshipPct: i === 4 ? 25 : 0, paymentFrequency: "termly" },
      consents: { enrolment: true, dataPrivacy: true, media: i % 2 === 0, crossBorderStorage: false, givenBy: `Parent of ${first}`, givenAt: new Date().toISOString() },
    }).returning();
    const [g] = await db.insert(s.guardians).values({
      schoolId: school.id, name: i === 4 ? parentUser.name : `${["Mr.", "Mrs."][i % 2]} ${last}`, relationship: i % 2 ? "Mother" : "Father",
      phone: `+2567720000${String(i + 10)}`, userId: i === 4 ? parentUser.id : null,
    }).returning();
    await db.insert(s.studentGuardians).values({ studentId: stu.id, guardianId: g.id, isPrimaryFeePayer: true });
    await db.insert(s.enrolments).values({ schoolId: school.id, studentId: stu.id, yearId: y2026.id, streamId: s4a.id, admittedOn: "2026-02-02" });

    const ability = 35 + rnd() * 55;
    for (const sub of s4Subjects) {
      const cw = clamp(ability + (rnd() - 0.5) * 25);
      const ex = clamp(ability + (rnd() - 0.5) * 30);
      const total = weightedTotal(cw, ex, defaultSettings.grading.courseworkWeight);
      await db.insert(s.assessments).values({
        schoolId: school.id, termId: term3.id, streamId: s4a.id, subjectId: sub.id, studentId: stu.id,
        coursework: String(cw), exam: String(ex), total: String(total), grade: gradeFor(total, defaultSettings.grading.scale)?.grade,
        status: sub.code === "ENG" ? "submitted" : "published", enteredBy: sub.department === "Sciences" ? hod.id : teacher.id,
      });
    }
  }

  // Applications at different stages of the pipeline
  const p1 = levelRows.find((l) => l.name === "P1")!;
  const s1 = levelRows.find((l) => l.name === "S1")!;
  const apps = [
    ["Mary", "Nabukenya", "applied", p1], ["Samuel", "Okot", "under_review", s1], ["Ruth", "Kyomuhendo", "docs_missing", s1],
    ["Isaac", "Lubega", "interview_set", s1], ["Faith", "Auma", "payment_pending", p1],
  ] as const;
  for (const [i, [first, last, status, level]] of apps.entries()) {
    await db.insert(s.applications).values({
      schoolId: school.id, ref: `APP-2027-${String(i + 1).padStart(4, "0")}`, status, applicantName: `${first} ${last}`, levelId: level.id,
      interviewAt: status === "interview_set" ? new Date("2026-12-18T09:00:00+03:00") : null,
      data: {
        student: { firstName: first, lastName: last, gender: i % 2 ? "male" : "female", dateOfBirth: level.name === "P1" ? "2020-03-14" : "2013-06-02", nationality: "Ugandan" },
        academic: { levelId: level.id, previousSchool: level.name === "S1" ? "Kitante Primary" : "" },
        guardian: { name: `Guardian of ${first}`, relationship: "Mother", phone: `+25670100000${i}` },
        documents: { birthCertificate: "true", reportCard: status === "docs_missing" ? "false" : "true", photo: "true" },
        notes: { notes: "" },
      },
    });
  }

  // Fees for Term 3, invoices for S4 A, and a few payments through the escrow ledger
  await db.insert(s.feeItems).values([
    { schoolId: school.id, termId: term3.id, name: "Tuition", amount: 850_000 },
    { schoolId: school.id, termId: term3.id, name: "Development fund", amount: 100_000 },
    { schoolId: school.id, termId: term3.id, studentType: "boarding", name: "Boarding", amount: 600_000 },
    { schoolId: school.id, termId: term3.id, levelId: s4.id, name: "UNEB registration (UCE)", amount: 165_000 },
  ]);
  const ctx = { user: { id: admin.id }, school: { id: school.id } };
  await generateInvoices(ctx, term3.id, "2026-09-30");
  const inv = await db.select().from(s.invoices).where(eq(s.invoices.schoolId, school.id));
  for (const [i, invoice] of inv.slice(0, 6).entries()) {
    const p = await recordPayment(ctx, {
      invoiceId: invoice.id, amount: i % 2 ? invoice.amount - invoice.discount : 500_000,
      method: i % 3 === 0 ? "airtel_money" : "mtn_momo", payerPhone: "+256772000099", providerRef: `DEMO-${i}`,
    });
    if (i < 5) await clearPayment(ctx, p.id);
  }

  console.log(`Seeded "${school.name}". Sign in with any demo account and the password "${DEMO_PASSWORD}":`);
  console.log("  admin@demo.educom.test (Institution Admin)\n  bursar@demo.educom.test (Finance HOD)\n  hod.sciences@demo.educom.test (HOD Sciences)\n  teacher@demo.educom.test (Staff, English S4)\n  parent@demo.educom.test (Parent)\n  sysadmin@educom.test (System Admin)");
}

function clamp(n: number) { return Math.round(Math.max(0, Math.min(100, n))); }
function mulberry32(a: number) {
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
