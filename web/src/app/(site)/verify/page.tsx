import type { Metadata } from "next";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { formatUGX } from "@/lib/money";
import { initials } from "@/lib/receipt-rules";
import { codeMatches, receiptCode, receiptSecret } from "@/lib/receipt-code";
import { getT } from "@/lib/i18n";
import { fill } from "@/lib/i18n-dict";

export const metadata: Metadata = { title: "Check a receipt", description: "Confirm that a school fee receipt issued through EDUCOM is genuine." };

const clean = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 40) : "");

/** Anyone holding an EDUCOM fee receipt can confirm it is genuine with its number and check code (C-EDU-046). The answer gives
 *  the school, amount and date, and only the learner's initials, so the code reveals as little as possible. */
export default async function Verify({ searchParams }: PageProps<"/verify">) {
  const { t } = await getT();
  const sp = await searchParams;
  const no = clean(sp.no).toUpperCase(), code = clean(sp.code);
  let found: null | { school: string; receiptNo: string; amount: number; refunded: number; status: string; paidAt: string; who: string } = null;
  if (no && code) {
    const rows = await db.select({ p: s.payments, school: s.schools.name, first: s.students.firstName, last: s.students.lastName })
      .from(s.payments).innerJoin(s.schools, eq(s.schools.id, s.payments.schoolId))
      .innerJoin(s.invoices, eq(s.invoices.id, s.payments.invoiceId)).innerJoin(s.students, eq(s.students.id, s.invoices.studentId))
      .where(and(eq(s.payments.receiptNo, no), inArray(s.payments.status, ["cleared", "refunded"]))).limit(50);
    const secret = receiptSecret();
    const hit = rows.find((r) => codeMatches(code, receiptCode(r.p.id, secret)));
    if (hit) found = { school: hit.school, receiptNo: hit.p.receiptNo!, amount: hit.p.amount, refunded: hit.p.refunded, status: hit.p.status,
      paidAt: (hit.p.clearedAt ?? hit.p.createdAt).toLocaleDateString("en-GB", { timeZone: "Africa/Kampala", dateStyle: "long" }), who: initials(hit.first, hit.last) };
  }
  return (
    <div className="mx-auto max-w-xl px-5 pt-16">
      <h1 className="display text-4xl font-extrabold">{t("Check a receipt")}</h1>
      <p className="s-muted mt-4 text-lg leading-8">{t("Enter the receipt number and the check code printed at the bottom of a school fee receipt from EDUCOM.")}</p>
      <form className="mt-8 space-y-4 rounded-3xl border border-[var(--s-line)] p-5 sm:p-8">
        <div><label className="mb-1 block text-sm font-medium" htmlFor="v-no">{t("Receipt number")}</label><input id="v-no" name="no" defaultValue={no} className="s-field font-mono" placeholder="RCP-000123" required maxLength={40} /></div>
        <div><label className="mb-1 block text-sm font-medium" htmlFor="v-code">{t("Check code")}</label><input id="v-code" name="code" defaultValue={code} className="s-field font-mono" placeholder="ABCDE-12345" required maxLength={40} autoComplete="off" /></div>
        <button className="s-btn">{t("Check")}</button>
      </form>
      {no && code && (found ? (
        <div className="mt-6 rounded-3xl border-2 border-[var(--s-green)] p-5 sm:p-8" role="status">
          <p className="text-lg font-semibold">{t("This receipt is genuine.")}</p>
          <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
            <dt className="s-muted">{t("School")}</dt><dd>{found.school}</dd>
            <dt className="s-muted">{t("Receipt")}</dt><dd className="font-mono">{found.receiptNo}</dd>
            <dt className="s-muted">{t("Amount")}</dt><dd>{formatUGX(found.amount)}</dd>
            <dt className="s-muted">{t("Paid on")}</dt><dd>{found.paidAt}</dd>
            <dt className="s-muted">{t("Learner")}</dt><dd>{found.who}</dd>
          </dl>
          {found.refunded > 0 && <p className="mt-3 text-sm">{found.status === "refunded" ? t("This payment was later refunded in full.") : fill(t("%s of this payment was later refunded."), formatUGX(found.refunded))}</p>}
        </div>
      ) : (
        <div className="mt-6 rounded-3xl border-2 border-red-500 p-5 sm:p-8" role="alert">
          <p className="text-lg font-semibold">{t("No receipt matches that number and code.")}</p>
          <p className="s-muted mt-2 text-sm">{t("Check both for typing mistakes. If they are right, the receipt may not be genuine: ask the school's bursar.")}</p>
        </div>
      ))}
    </div>
  );
}
