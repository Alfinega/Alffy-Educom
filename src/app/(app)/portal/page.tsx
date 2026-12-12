import type { Metadata } from "next";
import Link from "next/link";
import { and, eq, or } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { activeYear, currentTerm, streamsOf, streamLabel } from "@/lib/queries";
import { paidByInvoice } from "@/lib/fees";
import { formatUGX } from "@/lib/money";

export const metadata: Metadata = { title: "My children" };

export default async function Portal() {
  const ctx = await requirePage("portal");
  // Relational scope: a parent sees only children linked to their account; a student sees only themself.
  const kids = await db.selectDistinct({ st: s.students }).from(s.students)
    .leftJoin(s.studentGuardians, eq(s.studentGuardians.studentId, s.students.id))
    .leftJoin(s.guardians, eq(s.guardians.id, s.studentGuardians.guardianId))
    .where(and(eq(s.students.schoolId, ctx.school.id), or(eq(s.guardians.userId, ctx.user.id), eq(s.students.userId, ctx.user.id))));
  const [year, term, streams] = await Promise.all([activeYear(ctx.school.id), currentTerm(ctx.school.id), streamsOf(ctx.school.id)]);

  return (
    <div className="space-y-6">
      <div><h1 className="h1">My children</h1><p className="muted">{term ? `${term.name}, ${term.year}` : ""}</p></div>
      {!kids.length && <div className="card muted">No children are linked to your account yet. Ask the school office to link you.</div>}
      <div className="grid gap-4 md:grid-cols-2">
        {await Promise.all(kids.map(async ({ st }) => {
          const enrol = year ? await db.query.enrolments.findFirst({ where: and(eq(s.enrolments.studentId, st.id), eq(s.enrolments.yearId, year.id)) }) : undefined;
          const stream = streams.find((x) => x.id === enrol?.streamId);
          const inv = term ? await db.query.invoices.findFirst({ where: and(eq(s.invoices.studentId, st.id), eq(s.invoices.termId, term.id)) }) : undefined;
          const paid = inv ? (await paidByInvoice([inv.id])).get(inv.id) ?? 0 : 0;
          return (
            <div key={st.id} className="card space-y-3">
              <div>
                <div className="text-lg font-semibold">{st.firstName} {st.lastName}</div>
                <div className="muted">{stream ? streamLabel(stream) : "Not enrolled this year"} · {st.studentNo}</div>
              </div>
              {inv && (
                <div className="rounded-lg bg-stone-50 p-3 text-sm">
                  <div className="flex justify-between"><span>School fees</span><span className="badge">{inv.status}</span></div>
                  <div className="mt-1 text-xl font-semibold">{formatUGX(inv.amount - inv.discount - paid)} <span className="text-sm font-normal text-stone-500">to pay</span></div>
                  <div className="text-xs text-stone-500">Pay by MTN MoMo or Airtel Money with invoice {inv.number}.</div>
                </div>
              )}
              {term && <Link className="btn-secondary" href={`/reports/${st.id}?term=${term.id}`}>View report card</Link>}
            </div>
          );
        }))}
      </div>
    </div>
  );
}
