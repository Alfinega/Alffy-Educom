import type { Metadata } from "next";
import { and, avg, count, desc, eq, gt, gte, inArray, isNotNull, sql, sum } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { activeYear, currentTerm, streamLabel, streamsOf, termsOf, todayUG } from "@/lib/queries";
import { formatUGX } from "@/lib/money";
import { attendanceRate, pct, schoolDays, shortDate } from "@/lib/analytics";
import { BarList, ChartCard, Columns, StatTile, TableView } from "@/components/charts";
import { usageOf } from "@/lib/usage";
import { ROLE_LABEL } from "@/lib/rbac";
import { fill } from "@/lib/i18n-dict";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Analytics") };
}

export default async function Analytics() {
  const { t } = await getT();
  const ctx = await requirePage("analytics.view");
  const sid = ctx.school.id;
  const money = ctx.perms.has("fees.view");
  const [year, term, streams, terms] = await Promise.all([activeYear(sid), currentTerm(sid), streamsOf(sid), termsOf(sid)]);
  const today = todayUG();
  const days14 = schoolDays(today, 14);
  const from30 = new Date(Date.parse(`${today}T00:00:00Z`) - 30 * 86400_000).toISOString().slice(0, 10);
  const weekAgo = new Date(new Date().getTime() - 7 * 86400_000);
  const monthAgo = new Date(new Date().getTime() - 30 * 86400_000);
  const yearTerms = year ? terms.filter((t) => t.yearId === year.id).sort((a, b) => a.number - b.number) : [];

  const [enrol, att30, attDaily, subj, members, active, recentAsg, fees, paid, community] = await Promise.all([
    year ? db.select({ streamId: s.enrolments.streamId, n: count() }).from(s.enrolments).where(and(eq(s.enrolments.schoolId, sid), eq(s.enrolments.yearId, year.id), eq(s.enrolments.status, "active"))).groupBy(s.enrolments.streamId) : [],
    db.select({ streamId: s.attendance.streamId, status: s.attendance.status, n: count() }).from(s.attendance).where(and(eq(s.attendance.schoolId, sid), gte(s.attendance.date, from30))).groupBy(s.attendance.streamId, s.attendance.status),
    db.select({ date: s.attendance.date, status: s.attendance.status, n: count() }).from(s.attendance).where(and(eq(s.attendance.schoolId, sid), gte(s.attendance.date, days14[0]))).groupBy(s.attendance.date, s.attendance.status),
    term ? db.select({ subject: s.subjects.name, avg: avg(s.assessments.total), n: count() }).from(s.assessments).innerJoin(s.subjects, eq(s.subjects.id, s.assessments.subjectId))
      .where(and(eq(s.assessments.schoolId, sid), eq(s.assessments.termId, term.id), isNotNull(s.assessments.total))).groupBy(s.subjects.name) : [],
    db.selectDistinct({ u: s.memberships.userId }).from(s.memberships).where(eq(s.memberships.schoolId, sid)),
    db.selectDistinct({ u: s.memberships.userId }).from(s.memberships).innerJoin(s.users, eq(s.users.id, s.memberships.userId)).where(and(eq(s.memberships.schoolId, sid), gt(s.users.lastLoginAt, weekAgo))),
    db.select({ id: s.assignments.id, title: s.assignments.title, streamId: s.assignments.streamId, subs: sql<number>`(select count(*)::int from submissions x where x.assignment_id = ${s.assignments.id})` })
      .from(s.assignments).where(eq(s.assignments.schoolId, sid)).orderBy(desc(s.assignments.dueAt)).limit(8),
    money && yearTerms.length ? db.select({ termId: s.invoices.termId, billed: sql<string>`coalesce(sum(${s.invoices.amount} - ${s.invoices.discount}),0)` }).from(s.invoices)
      .where(and(eq(s.invoices.schoolId, sid), inArray(s.invoices.termId, yearTerms.map((t) => t.id)), sql`${s.invoices.status} <> 'void'`)).groupBy(s.invoices.termId) : [],
    money && yearTerms.length ? db.select({ termId: s.invoices.termId, paid: sql<string>`sum(${s.payments.amount} - ${s.payments.refunded})` }).from(s.payments).innerJoin(s.invoices, eq(s.invoices.id, s.payments.invoiceId))
      .where(and(eq(s.payments.schoolId, sid), eq(s.payments.status, "cleared"), inArray(s.invoices.termId, yearTerms.map((t) => t.id)))).groupBy(s.invoices.termId) : [],
    Promise.all([
      db.select({ n: count() }).from(s.posts).where(and(eq(s.posts.schoolId, sid), gt(s.posts.createdAt, monthAgo))),
      db.select({ n: count(), v: sum(s.purchases.amount) }).from(s.purchases).where(and(eq(s.purchases.schoolId, sid), gt(s.purchases.createdAt, monthAgo), inArray(s.purchases.state, ["SETTLED", "DELIVERY_CONFIRMED", "DISPUTE_RESOLVED_SELLER"]))),
      db.select({ n: count() }).from(s.purchases).where(and(eq(s.purchases.schoolId, sid), gt(s.purchases.createdAt, monthAgo), isNotNull(s.purchases.disputedAt))),
      db.select({ n: count() }).from(s.purchases).where(and(eq(s.purchases.schoolId, sid), gt(s.purchases.createdAt, monthAgo))),
      db.select({ v: sum(s.walletTopups.amount) }).from(s.walletTopups).where(and(eq(s.walletTopups.schoolId, sid), eq(s.walletTopups.status, "cleared"), gt(s.walletTopups.createdAt, monthAgo))),
      db.select({ n: count() }).from(s.polls).where(and(eq(s.polls.schoolId, sid), gt(s.polls.createdAt, monthAgo))),
    ]),
  ]);

  const label = new Map(streams.map((x) => [x.id, streamLabel(x)]));
  const enrolled = new Map(enrol.map((e) => [e.streamId, e.n]));
  const totalEnrolled = enrol.reduce((a, e) => a + e.n, 0);
  const overall = attendanceRate(att30);
  const byStream = streams.map((x) => ({ x, ...attendanceRate(att30.filter((a) => a.streamId === x.id)) })).filter((r) => r.rate !== null).sort((a, b) => (a.rate ?? 0) - (b.rate ?? 0));
  const daily = days14.map((d) => { const r = attendanceRate(attDaily.filter((a) => a.date === d)); return { label: shortDate(d), value: r.rate, note: r.marked ? `${r.marked} marked` : undefined }; });
  const subjects = subj.map((r) => ({ subject: r.subject, avg: Math.round(Number(r.avg ?? 0) * 10) / 10, n: r.n })).sort((a, b) => b.avg - a.avg);
  const feeRows = yearTerms.map((t) => { const b = Number(fees.find((f) => f.termId === t.id)?.billed ?? 0), p = Number(paid.find((f) => f.termId === t.id)?.paid ?? 0); return { t, b, p }; }).filter((r) => r.b > 0);
  const termFee = term ? feeRows.find((r) => r.t.id === term.id) : undefined;
  const asg = recentAsg.map((a) => ({ ...a, of: enrolled.get(a.streamId) ?? 0 }));
  const [[posts], [sales], [disputes], [orders], [topups], [pollsN]] = community;
  const usage = await usageOf(sid, 30);
  const busiest = Math.max(1, ...usage.daily.map((d) => d.n));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="h1">{t("Analytics")}</h1>
        <p className="muted">{t("How")}{" "}{ctx.school.name}{" "}{t("is doing")}{term ? `, ${term.name} ${term.year}` : ""}{t(". Figures update as people use EDUCOM. Attendance covers the last 30 days.")}</p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatTile label={t("Students enrolled")} value={totalEnrolled} note={year ? `${year.name}, ${enrol.length} classes` : t("No active year")} />
        <StatTile label={t("Attendance, 30 days")} value={overall.rate === null ? "–" : `${overall.rate}%`} note={fill(t("%s marks"), overall.marked)} />
        {money && <StatTile label={t("Fees collected this term")} value={termFee ? `${pct(termFee.p, termFee.b)}%` : "–"} note={termFee ? `${formatUGX(termFee.p, ctx.school.currency)} of ${formatUGX(termFee.b, ctx.school.currency)}` : t("No invoices yet")} />}
        <StatTile label={t("Active in the last 7 days")} value={`${active.length} of ${members.length}`} note={fill(t("%s% of people signed in"), pct(active.length, members.length))} />
      </div>

      <ChartCard title={t("Daily attendance")} sub={t("Share of students present or late on each school day of the last three weeks.")}>
        <Columns points={daily} empty={t("No attendance marked in the last three weeks.")} />
        <TableView head={[t("Day"), t("Present or late"), t("Marks")]} rows={days14.map((d, i) => [shortDate(d), daily[i].value === null ? "–" : `${daily[i].value}%`, daily[i].note ?? "0"])} />
      </ChartCard>

      <div className="grid gap-6 lg:grid-cols-2">
        <ChartCard title={t("Attendance by class")} sub={t("Lowest first, so the classes that need attention are at the top.")}>
          <BarList max={100} rows={byStream.map((r) => ({ label: streamLabel(r.x), value: r.rate ?? 0, display: `${r.rate}%`, note: `${r.marked} marks in 30 days` }))} empty={t("No attendance marked in the last 30 days.")} />
          <TableView head={[t("Class"), t("Rate"), t("Marks")]} rows={byStream.map((r) => [streamLabel(r.x), `${r.rate}%`, r.marked])} />
        </ChartCard>

        <ChartCard title={t("Enrolment by class")} sub={t("Students in each class against its capacity.")}>
          <BarList rows={streams.filter((x) => enrolled.has(x.id)).map((x) => ({ label: streamLabel(x), value: enrolled.get(x.id) ?? 0, display: `${enrolled.get(x.id)} / ${x.capacity}`, note: `${pct(enrolled.get(x.id) ?? 0, x.capacity)}% full` }))} max={Math.max(1, ...streams.map((x) => x.capacity))} empty={t("Nobody is enrolled in the active year yet.")} />
          <TableView head={[t("Class"), t("Students"), t("Capacity")]} rows={streams.filter((x) => enrolled.has(x.id)).map((x) => [streamLabel(x), enrolled.get(x.id) ?? 0, x.capacity])} />
        </ChartCard>

        <ChartCard title={t("Subject averages")} sub={term ? fill(t("Average total mark out of 100, %s."), term.name) : t("Average total mark out of 100.")}>
          <BarList max={100} rows={subjects.map((r) => ({ label: r.subject, value: r.avg, display: `${r.avg}`, note: `${r.n} students marked` }))} empty={t("No marks entered this term yet.")} />
          <TableView head={[t("Subject"), t("Average"), t("Students")]} rows={subjects.map((r) => [r.subject, r.avg, r.n])} />
        </ChartCard>

        <ChartCard title={t("Assignment hand-in")} sub={t("Latest assignments: share of the class that handed in.")}>
          <BarList max={100} rows={asg.map((a) => ({ label: `${a.title} · ${label.get(a.streamId) ?? ""}`, value: pct(a.subs, a.of), display: `${a.subs} / ${a.of}`, note: `${pct(a.subs, a.of)}% handed in` }))} empty={t("No assignments set yet.")} />
          <TableView head={[t("Assignment"), t("Handed in"), t("Class size")]} rows={asg.map((a) => [`${a.title} (${label.get(a.streamId) ?? ""})`, a.subs, a.of])} />
        </ChartCard>

        {money && (
          <ChartCard title={t("Fee collection by term")} sub={year ? fill(t("Collected against billed, %s."), year.name) : undefined}>
            <BarList max={100} rows={feeRows.map((r) => ({ label: `${r.t.name}`, value: pct(r.p, r.b), display: `${pct(r.p, r.b)}%`, note: `${formatUGX(r.p, ctx.school.currency)} of ${formatUGX(r.b, ctx.school.currency)}` }))} empty={t("No invoices this year yet.")} />
            <TableView head={[t("Term"), t("Billed"), t("Collected"), t("Share")]} rows={feeRows.map((r) => [r.t.name, formatUGX(r.b, ctx.school.currency), formatUGX(r.p, ctx.school.currency), `${pct(r.p, r.b)}%`])} />
          </ChartCard>
        )}

        <ChartCard title={t("Community, last 30 days")} sub={t("Feed, marketplace, wallets and voting.")}>
          <dl className="grid grid-cols-2 gap-4 text-sm">
            <div><dt className="text-stone-500">{t("Feed posts")}</dt><dd className="text-xl font-semibold tabular-nums">{posts.n}</dd></div>
            <div><dt className="text-stone-500">{t("Marketplace sales")}</dt><dd className="text-xl font-semibold tabular-nums">{sales.n}</dd><dd className="text-xs text-stone-500">{formatUGX(Number(sales.v ?? 0), ctx.school.currency)}</dd></div>
            <div><dt className="text-stone-500">{t("Orders disputed")}</dt><dd className="text-xl font-semibold tabular-nums">{disputes.n}</dd><dd className="text-xs text-stone-500">{pct(disputes.n, orders.n)}{t("% of")}{" "}{orders.n} orders</dd></div>
            <div><dt className="text-stone-500">{t("Wallet top-ups")}</dt><dd className="text-xl font-semibold tabular-nums">{formatUGX(Number(topups.v ?? 0), ctx.school.currency)}</dd></div>
            <div><dt className="text-stone-500">{t("Polls and elections")}</dt><dd className="text-xl font-semibold tabular-nums">{pollsN.n}</dd></div>
          </dl>
        </ChartCard>

        <ChartCard title={t("Who uses EDUCOM")} sub={t("People who signed in, by role. Support sign-ins by EDUCOM staff aren't counted.")}>
          <BarList max={100} rows={usage.roles.map((r) => ({ label: ROLE_LABEL[r.role] ?? r.role, value: pct(r.active30, r.people), display: `${r.active30} / ${r.people}`, note: `${r.active7} in the last 7 days, ${r.active30} in 30` }))} empty={t("Nobody has signed in yet.")} />
          <TableView head={[t("Role"), t("People"), t("Last 7 days"), t("Last 30 days")]} rows={usage.roles.map((r) => [ROLE_LABEL[r.role] ?? r.role, r.people, r.active7, r.active30])} />
        </ChartCard>

        <ChartCard title={t("What people use, last 30 days")} sub={t("Changes saved in each part of EDUCOM.")}>
          <BarList rows={usage.areas.slice(0, 12).map((a) => ({ label: a.area, value: a.n, display: String(a.n) }))} empty={t("No changes saved in the last 30 days.")} />
          <TableView head={[t("Part of EDUCOM"), t("Changes")]} rows={usage.areas.map((a) => [a.area, a.n])} />
        </ChartCard>

        <ChartCard title={t("Busiest days, last 30 days")} sub={t("Changes saved each day, Kampala time.")}>
          <Columns max={busiest} unit="" points={usage.daily.map((d) => ({ label: shortDate(d.day), value: d.n }))} empty={t("No changes saved in the last 30 days.")} />
        </ChartCard>
      </div>
    </div>
  );
}
