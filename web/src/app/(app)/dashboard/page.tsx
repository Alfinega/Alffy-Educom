import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { and, count, desc, eq, gte, inArray, isNull, lt, lte, ne, notInArray, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requireCtx, type Ctx } from "@/lib/auth";
import { currentTerm } from "@/lib/queries";
import { ledgerBalances } from "@/lib/fees";
import { formatUGX } from "@/lib/money";
import { waitingFor } from "@/lib/approvals";
import { ROLE_LABEL } from "@/lib/rbac";
import { isSystemStaff, SYSTEM_ROLE_LABEL } from "@/lib/chain-rules";
import { Stat, WaitingCard } from "@/components/waiting";
import { SetupChecklist } from "./setup-checklist";
import { currentLocale, getT } from "@/lib/i18n";
import { actionText, dateLocale, valueLabel } from "@/lib/i18n-format";
import { fill } from "@/lib/i18n-dict";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Dashboard") };
}

const kampalaToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Kampala" });
const kampalaWeekday = () => { const d = new Date(new Date().toLocaleString("en-US", { timeZone: "Africa/Kampala" })).getDay(); return d === 0 ? 7 : d; };
const DAYS = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/**
 * One dashboard, built from the roles this person holds in the active school: Institution Admin, HOD (and the
 * Finance HOD / bursar), teacher, and each non-teaching office (library, transport, boarding, stores, HR,
 * finance, counselling). Students and parents have the portal; EDUCOM staff also have /platform.
 */
export default async function Dashboard() {
  const { t } = await getT();
  const ctx = await requireCtx();
  const schoolRoles = ctx.memberships.map((m) => m.role);
  if (ctx.user.systemRole === "system_operator") redirect("/platform"); // operators work read-only on the platform console
  if (!ctx.user.systemRole && schoolRoles.every((r) => r === "student" || r === "parent")) redirect("/portal");

  const isAdmin = ctx.roles.has("institution_admin") || isSystemStaff(ctx.user.systemRole);
  const staffMs = ctx.memberships.filter((m) => m.role === "hod" || m.role === "staff");
  const depts = new Set(staffMs.map((m) => m.department ?? ""));
  const isFinance = ctx.perms.has("fees.view") && !isAdmin;
  const hodDepts = ctx.memberships.filter((m) => m.role === "hod" && m.department).map((m) => m.department!);
  const term = await currentTerm(ctx.school.id);
  const waiting = await waitingFor(ctx);

  const roleText = [
    ctx.user.systemRole ? `${SYSTEM_ROLE_LABEL[ctx.user.systemRole]} (EDUCOM)` : null,
    ...ctx.memberships.map((m) => t(ROLE_LABEL[m.role]) + (m.department ? ` · ${m.department}` : "") + (m.attributes.title ? ` · ${m.attributes.title}` : "")),
  ].filter(Boolean).join(", ");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="h1">{t("Good day,")}{" "}{ctx.user.name.split(" ").find((w) => !w.endsWith(".")) ?? ctx.user.name}</h1>
        <p className="muted">{roleText} · {term ? `${term.name}, ${term.year}` : t("No active academic year. Set one up in Settings.")}</p>
        {ctx.user.systemRole && <p className="mt-1 text-sm"><Link href="/platform" className="underline">{t("Open the EDUCOM platform console")}</Link></p>}
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {ctx.perms.has("settings.manage") && <SetupChecklist ctx={ctx} />}
          {isAdmin && <AdminBlock ctx={ctx} termId={term?.id ?? null} termLabel={term ? `${term.name} ${term.year}` : ""} />}
          {isFinance && <FinanceBlock ctx={ctx} termId={term?.id ?? null} />}
          {hodDepts.length > 0 && <HodBlock ctx={ctx} depts={hodDepts} />}
          {staffMs.length > 0 && <TeachingBlock ctx={ctx} termId={term?.id ?? null} />}
          {depts.has("Library") && <LibraryBlock ctx={ctx} />}
          {depts.has("Transport") && <TransportBlock ctx={ctx} />}
          {depts.has("Boarding") && <BoardingBlock ctx={ctx} />}
          {depts.has("Stores") && <StoresBlock ctx={ctx} />}
          {depts.has("HR") && <HrBlock ctx={ctx} />}
          {isAdmin && <RecentBlock ctx={ctx} />}
        </div>
        <div className="space-y-6">
          <WaitingCard items={waiting} />
          {staffMs.length > 0 && <MineBlock ctx={ctx} />}
        </div>
      </div>
    </div>
  );
}

async function Section({ title, children, href, linkText }: { title: string; children: React.ReactNode; href?: string; linkText?: string }) {
  const { t } = await getT();
  return (
    <section className="space-y-3">
      <div className="flex items-baseline justify-between"><h2 className="h2">{title}</h2>{href && <Link href={href} className="text-sm underline">{linkText ?? t("Open")}</Link>}</div>
      {children}
    </section>
  );
}
const Grid = ({ children }: { children: React.ReactNode }) => <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{children}</div>;
const num = (r: { n: number | string }[]) => Number(r[0]?.n ?? 0);

/* ───────────── Institution Admin (and EDUCOM staff looking at a school) ───────────── */
async function AdminBlock({ ctx, termId, termLabel }: { ctx: Ctx; termId: string | null; termLabel: string }) {
  const { t } = await getT();
  const sid = ctx.school.id;
  const today = kampalaToday();
  const [students, apps, staff, att, money] = await Promise.all([
    db.select({ n: count() }).from(s.students).where(and(eq(s.students.schoolId, sid), eq(s.students.status, "active"))),
    db.select({ n: count() }).from(s.applications).where(and(eq(s.applications.schoolId, sid), notInArray(s.applications.status, ["enrolled", "rejected"]))),
    db.select({ n: count() }).from(s.memberships).where(and(eq(s.memberships.schoolId, sid), inArray(s.memberships.role, ["institution_admin", "hod", "staff"]))),
    db.select({ marked: count(), present: sql<number>`count(*) filter (where ${s.attendance.status} in ('present','late'))` }).from(s.attendance).where(and(eq(s.attendance.schoolId, sid), eq(s.attendance.date, today))),
    termId ? db.select({
      billed: sql<string>`coalesce(sum(${s.invoices.amount} - ${s.invoices.discount}),0)`,
      paid: sql<string>`coalesce((select sum(p.amount - p.refunded) from payments p join invoices i on i.id = p.invoice_id where p.status = 'cleared' and i.term_id = ${termId}),0)`,
    }).from(s.invoices).where(and(eq(s.invoices.schoolId, sid), eq(s.invoices.termId, termId))).then((r) => r[0]) : null,
  ]);
  const balances = await ledgerBalances(sid);
  const pct = money && Number(money.billed) ? Math.round((Number(money.paid) / Number(money.billed)) * 100) : 0;
  return (
    <Section title={t("Your school")}>
      <Grid>
        <Stat label={t("Active students")} value={num(students)} href="/students" />
        <Stat label={t("Staff")} value={num(staff)} href="/hr" />
        <Stat label={t("Open applications")} value={num(apps)} href="/admissions" />
        <Stat label={t("Attendance today")} value={att[0]?.marked ? `${Math.round((Number(att[0].present) / att[0].marked) * 100)}%` : t("Not marked")} hint={fill(t("%s students marked"), att[0]?.marked ?? 0)} href="/attendance" />
        {money && <Stat label={fill(t("Billed · %s"), termLabel)} value={formatUGX(Number(money.billed), ctx.school.currency)} href="/fees" />}
        {money && <Stat label={t("Collected")} value={`${formatUGX(Number(money.paid), ctx.school.currency)}`} hint={fill(t("%s% of billed"), pct)} href="/fees" />}
        <Stat label={t("Held in escrow, owed to school")} value={formatUGX(balances.owedToSchool, ctx.school.currency)} href="/fees" />
      </Grid>
    </Section>
  );
}

async function RecentBlock({ ctx }: { ctx: Ctx }) {
  const { t } = await getT();
  if (!ctx.perms.has("audit.view")) return null;
  const recent = await db.select().from(s.auditLogs).where(eq(s.auditLogs.schoolId, ctx.school.id)).orderBy(desc(s.auditLogs.createdAt)).limit(8);
  if (!recent.length) return null;
  const loc = dateLocale(await currentLocale());
  return (
    <Section title={t("Recent activity")} href="/audit" linkText={t("Audit log")}>
      <ul className="card space-y-1 text-sm">{recent.map((r) => (
        <li key={r.id} className="flex justify-between gap-4"><span className="text-xs">{actionText(t, r.action)}</span><span className="text-xs text-stone-500">{r.createdAt.toLocaleString(loc, { timeZone: "Africa/Kampala" })}</span></li>))}</ul>
    </Section>
  );
}

/* ───────────── Finance HOD (bursar) and finance officers ───────────── */
async function FinanceBlock({ ctx, termId }: { ctx: Ctx; termId: string | null }) {
  const { t } = await getT();
  const sid = ctx.school.id;
  const [money, unpaid, settlements, runs] = await Promise.all([
    termId ? db.select({
      billed: sql<string>`coalesce(sum(${s.invoices.amount} - ${s.invoices.discount}),0)`,
      paid: sql<string>`coalesce((select sum(p.amount - p.refunded) from payments p join invoices i on i.id = p.invoice_id where p.status = 'cleared' and i.term_id = ${termId}),0)`,
    }).from(s.invoices).where(and(eq(s.invoices.schoolId, sid), eq(s.invoices.termId, termId))).then((r) => r[0]) : null,
    db.select({ n: count() }).from(s.invoices).where(and(eq(s.invoices.schoolId, sid), inArray(s.invoices.status, ["unpaid", "partial"]))),
    db.select().from(s.settlements).where(eq(s.settlements.schoolId, sid)).orderBy(desc(s.settlements.createdAt)).limit(3),
    ctx.perms.has("payroll.manage") ? db.select().from(s.payrollRuns).where(eq(s.payrollRuns.schoolId, sid)).orderBy(desc(s.payrollRuns.month)).limit(1) : Promise.resolve([]),
  ]);
  const balances = await ledgerBalances(sid);
  return (
    <Section title={t("Finance office")} href="/fees" linkText={t("Fees")}>
      <Grid>
        {money && <Stat label={t("Billed this term")} value={formatUGX(Number(money.billed), ctx.school.currency)} href="/fees" />}
        {money && <Stat label={t("Collected")} value={formatUGX(Number(money.paid), ctx.school.currency)} hint={Number(money.billed) ? fill(t("%s% of billed"), Math.round((Number(money.paid) / Number(money.billed)) * 100)) : undefined} href="/fees" />}
        <Stat label={t("Invoices not fully paid")} value={num(unpaid)} href="/fees" />
        <Stat label={t("In escrow, owed to school")} value={formatUGX(balances.owedToSchool, ctx.school.currency)} hint={t("Released by EDUCOM after you schedule a settlement")} href="/fees" />
        {settlements[0] && <Stat label={t("Latest settlement")} value={formatUGX(settlements[0].amount, ctx.school.currency)} hint={settlements[0].status === "paid" ? t("Released by EDUCOM") : t("Waiting for EDUCOM to release")} />}
        {runs[0] && <Stat label={fill(t("Payroll %s"), runs[0].month)} value={runs[0].status.replace("_", " ")} href="/payroll" />}
      </Grid>
    </Section>
  );
}

/* ───────────── Head of Department ───────────── */
async function HodBlock({ ctx, depts }: { ctx: Ctx; depts: string[] }) {
  const { t } = await getT();
  const sid = ctx.school.id;
  const [people, subjects, drafts, corrections] = await Promise.all([
    db.select({ name: s.users.name, role: s.memberships.role, title: sql<string>`${s.memberships.attributes}->>'title'` }).from(s.memberships).innerJoin(s.users, eq(s.users.id, s.memberships.userId))
      .where(and(eq(s.memberships.schoolId, sid), inArray(s.memberships.department, depts), ne(s.memberships.userId, ctx.user.id))).orderBy(s.users.name),
    db.select({ n: count() }).from(s.subjects).where(and(eq(s.subjects.schoolId, sid), inArray(s.subjects.department, depts))),
    db.select({ n: sql<number>`count(distinct (${s.assessments.streamId}, ${s.assessments.subjectId}))` }).from(s.assessments).innerJoin(s.subjects, eq(s.subjects.id, s.assessments.subjectId))
      .where(and(eq(s.assessments.schoolId, sid), eq(s.assessments.status, "draft"), inArray(s.subjects.department, depts))),
    db.select({ n: count() }).from(s.gradeCorrections).innerJoin(s.assessments, eq(s.assessments.id, s.gradeCorrections.assessmentId)).innerJoin(s.subjects, eq(s.subjects.id, s.assessments.subjectId))
      .where(and(eq(s.assessments.schoolId, sid), inArray(s.subjects.department, depts))),
  ]);
  return (
    <Section title={fill(t("Department: %s"), depts.join(", "))} href="/grading" linkText={t("Grading")}>
      <Grid>
        <Stat label={t("People in your department")} value={people.length} href="/hr" />
        <Stat label={t("Subjects")} value={num(subjects)} />
        <Stat label={t("Classes still entering marks")} value={num(drafts)} href="/grading" />
        <Stat label={t("Grade corrections made")} value={num(corrections)} hint={t("HOD and above, with a reason")} href="/grading" />
      </Grid>
      {people.length > 0 && <div className="card text-sm"><ul className="grid gap-1 sm:grid-cols-2">{people.map((p) => <li key={p.name}>{p.name} <span className="muted text-xs">{p.title ?? ROLE_LABEL[p.role]}</span></li>)}</ul></div>}
    </Section>
  );
}

/* ───────────── Teachers (any staff or HOD with classes) ───────────── */
async function TeachingBlock({ ctx, termId }: { ctx: Ctx; termId: string | null }) {
  const { t } = await getT();
  const mids = ctx.memberships.filter((m) => m.role === "hod" || m.role === "staff").map((m) => m.id);
  const classes = await db.select({ stream: s.streams.name, level: s.levels.name, subject: s.subjects.name, streamId: s.streams.id })
    .from(s.teachingAssignments).innerJoin(s.streams, eq(s.streams.id, s.teachingAssignments.streamId)).innerJoin(s.levels, eq(s.levels.id, s.streams.levelId)).innerJoin(s.subjects, eq(s.subjects.id, s.teachingAssignments.subjectId))
    .where(inArray(s.teachingAssignments.membershipId, mids)).orderBy(s.levels.sortOrder, s.streams.name);
  if (!classes.length) return null;
  const day = kampalaWeekday();
  const today = kampalaToday();
  const streamIds = [...new Set(classes.map((c) => c.streamId))];
  const [lessons, toMark, unmarkedStreams, upcoming] = await Promise.all([
    termId ? db.select({ period: s.timetableSlots.period, room: s.timetableSlots.room, subject: s.subjects.name, stream: s.streams.name, level: s.levels.name }).from(s.timetableSlots)
      .innerJoin(s.subjects, eq(s.subjects.id, s.timetableSlots.subjectId)).innerJoin(s.streams, eq(s.streams.id, s.timetableSlots.streamId)).innerJoin(s.levels, eq(s.levels.id, s.streams.levelId))
      .where(and(eq(s.timetableSlots.termId, termId), inArray(s.timetableSlots.teacherId, mids), eq(s.timetableSlots.day, day))).orderBy(s.timetableSlots.period) : Promise.resolve([]),
    db.select({ n: count() }).from(s.submissions).innerJoin(s.assignments, eq(s.assignments.id, s.submissions.assignmentId))
      .where(and(eq(s.assignments.schoolId, ctx.school.id), eq(s.assignments.createdBy, ctx.user.id), isNull(s.submissions.markedAt))),
    db.select({ id: s.streams.id }).from(s.streams).where(and(inArray(s.streams.id, streamIds), sql`not exists (select 1 from attendance a where a.stream_id = ${s.streams.id} and a.date = ${today})`)),
    db.select({ title: s.assignments.title, dueAt: s.assignments.dueAt }).from(s.assignments)
      .where(and(eq(s.assignments.schoolId, ctx.school.id), eq(s.assignments.createdBy, ctx.user.id), gte(s.assignments.dueAt, new Date()))).orderBy(s.assignments.dueAt).limit(3),
  ]);
  return (
    <Section title={t("Your teaching")} href="/timetable" linkText={t("Timetable")}>
      <Grid>
        <Stat label={t("Classes you teach")} value={classes.length} />
        <Stat label={t("Registers not taken today")} value={day > 5 ? t("Weekend") : unmarkedStreams.length} href="/attendance" />
        <Stat label={t("Submissions to mark")} value={num(toMark)} href="/assignments" />
      </Grid>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="card text-sm">
          <h3 className="mb-2 font-medium">{fill(t("%s's lessons"), t(DAYS[day]))}</h3>
          {!lessons.length && <p className="muted">{t("No lessons on the timetable today.")}</p>}
          <ul className="space-y-1">{lessons.map((l) => <li key={l.period}>{t("Period")}{" "}{l.period}: {l.subject}, {l.level} {l.stream}{l.room && <span className="muted"> · {l.room}</span>}</li>)}</ul>
        </div>
        <div className="card text-sm">
          <h3 className="mb-2 font-medium">{t("Your classes")}</h3>
          <ul className="space-y-1">{classes.map((c) => <li key={c.streamId + c.subject}>{c.level} {c.stream} · {c.subject}</li>)}</ul>
          {upcoming.length > 0 && <><h3 className="mb-1 mt-3 font-medium">{t("Due soon")}</h3><ul>{upcoming.map((a) => <li key={a.title}>{a.title} <span className="muted text-xs">{a.dueAt.toLocaleDateString("en-GB", { timeZone: "Africa/Kampala" })}</span></li>)}</ul></>}
        </div>
      </div>
    </Section>
  );
}

/* ───────────── Non-teaching offices ───────────── */
async function LibraryBlock({ ctx }: { ctx: Ctx }) {
  const { t } = await getT();
  const sid = ctx.school.id, today = kampalaToday();
  const [[books], [out], [overdue], [res]] = await Promise.all([
    db.select({ titles: count(), copies: sql<number>`coalesce(sum(${s.books.copies}),0)` }).from(s.books).where(eq(s.books.schoolId, sid)),
    db.select({ n: count() }).from(s.loans).where(and(eq(s.loans.schoolId, sid), isNull(s.loans.returnedOn))),
    db.select({ n: count() }).from(s.loans).where(and(eq(s.loans.schoolId, sid), isNull(s.loans.returnedOn), lt(s.loans.dueOn, today))),
    db.select({ n: count() }).from(s.reservations).where(and(eq(s.reservations.schoolId, sid), isNull(s.reservations.fulfilledAt))),
  ]);
  return (
    <Section title={t("Library")} href="/library">
      <Grid>
        <Stat label={t("Titles")} value={books.titles} hint={fill(t("%s copies"), books.copies)} href="/library" />
        <Stat label={t("On loan")} value={out.n} href="/library" />
        <Stat label={t("Overdue")} value={overdue.n} href="/library" />
        <Stat label={t("Reservations waiting")} value={res.n} href="/library" />
      </Grid>
    </Section>
  );
}

async function TransportBlock({ ctx }: { ctx: Ctx }) {
  const { t } = await getT();
  const sid = ctx.school.id, today = kampalaToday();
  const [[vehicles], [routes], [riders], [trips]] = await Promise.all([
    db.select({ n: count(), seats: sql<number>`coalesce(sum(${s.vehicles.capacity}),0)` }).from(s.vehicles).where(eq(s.vehicles.schoolId, sid)),
    db.select({ n: count() }).from(s.routes).where(eq(s.routes.schoolId, sid)),
    db.select({ n: count() }).from(s.routeAssignments).innerJoin(s.routes, eq(s.routes.id, s.routeAssignments.routeId)).where(eq(s.routes.schoolId, sid)),
    db.select({ n: count() }).from(s.transportLogs).where(and(eq(s.transportLogs.schoolId, sid), sql`(${s.transportLogs.at} at time zone 'Africa/Kampala')::date = ${today}`)),
  ]);
  return (
    <Section title={t("Transport")} href="/transport">
      <Grid>
        <Stat label={t("Vehicles")} value={vehicles.n} hint={fill(t("%s seats"), vehicles.seats)} href="/transport" />
        <Stat label={t("Routes")} value={routes.n} href="/transport" />
        <Stat label={t("Students on routes")} value={riders.n} href="/transport" />
        <Stat label={t("Boarding scans today")} value={trips.n} href="/transport" />
      </Grid>
    </Section>
  );
}

async function BoardingBlock({ ctx }: { ctx: Ctx }) {
  const { t } = await getT();
  const sid = ctx.school.id;
  const [[beds], [taken], [incidents]] = await Promise.all([
    db.select({ n: sql<number>`coalesce(sum(${s.rooms.beds}),0)` }).from(s.rooms).innerJoin(s.hostels, eq(s.hostels.id, s.rooms.hostelId)).where(eq(s.hostels.schoolId, sid)),
    db.select({ n: count() }).from(s.bedAllocations).where(and(eq(s.bedAllocations.schoolId, sid), isNull(s.bedAllocations.checkedOutAt))),
    db.select({ n: count() }).from(s.hostelIncidents).where(and(eq(s.hostelIncidents.schoolId, sid), sql`${s.hostelIncidents.createdAt} > now() - interval '7 days'`)),
  ]);
  return (
    <Section title={t("Boarding")} href="/hostel" linkText={t("Hostel")}>
      <Grid>
        <Stat label={t("Beds")} value={Number(beds.n)} href="/hostel" />
        <Stat label={t("Boarders checked in")} value={taken.n} hint={Number(beds.n) ? fill(t("%s% full"), Math.round((taken.n / Number(beds.n)) * 100)) : undefined} href="/hostel" />
        <Stat label={t("Incidents this week")} value={incidents.n} href="/hostel" />
      </Grid>
    </Section>
  );
}

async function StoresBlock({ ctx }: { ctx: Ctx }) {
  const { t } = await getT();
  const sid = ctx.school.id;
  const items = await db.select({ name: s.inventoryItems.name, unit: s.inventoryItems.unit, reorder: s.inventoryItems.reorderLevel, qty: sql<number>`coalesce((select sum(m.qty) from stock_movements m where m.item_id = ${s.inventoryItems.id}),0)` })
    .from(s.inventoryItems).where(eq(s.inventoryItems.schoolId, sid)).orderBy(s.inventoryItems.name);
  const low = items.filter((i) => Number(i.qty) <= i.reorder);
  return (
    <Section title={t("Stores")} href="/inventory" linkText={t("Inventory")}>
      <Grid>
        <Stat label={t("Stock items")} value={items.length} href="/inventory" />
        <Stat label={t("At or below reorder level")} value={low.length} href="/inventory" />
      </Grid>
      {low.length > 0 && <div className="card text-sm"><h3 className="mb-1 font-medium">{t("Reorder soon")}</h3><ul>{low.map((i) => <li key={i.name}>{i.name}: {i.qty} {i.unit}{" "}{t("left (reorder at")}{" "}{i.reorder})</li>)}</ul></div>}
    </Section>
  );
}

async function HrBlock({ ctx }: { ctx: Ctx }) {
  const { t } = await getT();
  const sid = ctx.school.id, today = kampalaToday();
  const [[profiles], [away], [pending]] = await Promise.all([
    db.select({ n: count() }).from(s.staffProfiles).where(eq(s.staffProfiles.schoolId, sid)),
    db.select({ n: count() }).from(s.leaveRequests).where(and(eq(s.leaveRequests.schoolId, sid), eq(s.leaveRequests.status, "approved"), lte(s.leaveRequests.startsOn, today), gte(s.leaveRequests.endsOn, today))),
    db.select({ n: count() }).from(s.leaveRequests).where(and(eq(s.leaveRequests.schoolId, sid), inArray(s.leaveRequests.status, ["pending", "hod_approved"]))),
  ]);
  return (
    <Section title={t("Human resources")} href="/hr" linkText={t("HR and leave")}>
      <Grid>
        <Stat label={t("Staff records")} value={profiles.n} href="/hr" />
        <Stat label={t("On leave today")} value={away.n} href="/hr" />
        <Stat label={t("Leave in the approval chain")} value={pending.n} hint={t("HOD first, then the Institution Admin")} href="/hr" />
      </Grid>
    </Section>
  );
}

/* ───────────── Every member of staff: their own HR ───────────── */
async function MineBlock({ ctx }: { ctx: Ctx }) {
  const { t } = await getT();
  const mids = ctx.memberships.map((m) => m.id);
  const mine = await db.select().from(s.leaveRequests).where(inArray(s.leaveRequests.membershipId, mids)).orderBy(desc(s.leaveRequests.createdAt)).limit(3);
  const label: Record<string, string> = { pending: "Waiting for your HOD", hod_approved: "Waiting for the Institution Admin", approved: "Approved", rejected: "Not approved", cancelled: "Cancelled" };
  return (
    <section className="card text-sm">
      <div className="mb-2 flex items-baseline justify-between"><h2 className="h2">{t("My leave")}</h2><Link href="/hr" className="underline">{t("Ask for leave")}</Link></div>
      {!mine.length && <p className="muted">{t("No leave requests yet.")}</p>}
      <ul className="space-y-1">{mine.map((r) => <li key={r.id}>{t(valueLabel(r.type))} {r.startsOn} to {r.endsOn} · <span className="muted">{label[r.status] ? t(label[r.status]) : r.status}</span></li>)}</ul>
    </section>
  );
}
