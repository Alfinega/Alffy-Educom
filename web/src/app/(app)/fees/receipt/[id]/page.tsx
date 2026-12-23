import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requireCtx } from "@/lib/auth";
import { PrintButton } from "@/components/print-button";
import { idParam } from "@/lib/ids";
import { receiptSettings, receiptTotals } from "@/lib/receipt-rules";
import { receiptCode, receiptSecret } from "@/lib/receipt-code";
import { brandColour } from "@/lib/school-prefs";
import { getLoc, getT } from "@/lib/i18n";
import { ReceiptView } from "@/components/receipt-view";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Receipt") };
}

const METHOD: Record<string, string> = { mtn_momo: "MTN MoMo", airtel_money: "Airtel Money", card: "Card", bank: "Bank", cash: "Cash" };

/** Printable fee receipt. Finance staff see any receipt of their school; a student or guardian sees only their own. */
export default async function Receipt({ params }: PageProps<"/fees/receipt/[id]">) {
  const ctx = await requireCtx();
  const { t } = await getT();
  const loc = await getLoc();
  const id = idParam((await params).id);
  const row = await db.select({ p: s.payments, inv: s.invoices, st: s.students, term: s.terms }).from(s.payments)
    .innerJoin(s.invoices, eq(s.invoices.id, s.payments.invoiceId)).innerJoin(s.students, eq(s.students.id, s.invoices.studentId))
    .innerJoin(s.terms, eq(s.terms.id, s.invoices.termId))
    .where(and(eq(s.payments.id, id), eq(s.payments.schoolId, ctx.school.id))).then((r) => r[0]);
  if (!row || row.p.status !== "cleared" || !row.p.receiptNo) notFound();
  const staff = ctx.perms.has("fees.view") || ctx.perms.has("fees.record") || ctx.perms.has("fees.manage");
  if (!staff && row.st.userId !== ctx.user.id) {
    const guardian = await db.select({ id: s.guardians.id }).from(s.studentGuardians).innerJoin(s.guardians, eq(s.guardians.id, s.studentGuardians.guardianId))
      .where(and(eq(s.studentGuardians.studentId, row.st.id), eq(s.guardians.userId, ctx.user.id))).then((r) => r[0]);
    if (!guardian) redirect("/denied");
  }
  const all = await db.select().from(s.payments).where(eq(s.payments.invoiceId, row.inv.id));
  const totals = receiptTotals(row.inv, all, row.p.id)!;
  const layout = receiptSettings(ctx.school.settings.receipt);
  const by = row.p.recordedBy ? await db.query.users.findFirst({ where: eq(s.users.id, row.p.recordedBy), columns: { name: true } }) : null;
  const base = (process.env.BETTER_AUTH_URL || "https://educom.alfinega.com").replace(/\/$/, "");
  return (
    <div className="space-y-4">
      <div className="mx-auto flex max-w-xl justify-end print:hidden"><PrintButton /></div>
      <ReceiptView t={t} layout={layout}
        school={{ name: ctx.school.name, motto: ctx.school.motto, address: ctx.school.address, phone: ctx.school.phone, email: ctx.school.email, colour: brandColour(ctx.school.settings) }}
        d={{ receiptNo: row.p.receiptNo, student: `${row.st.firstName} ${row.st.lastName}`, admissionNo: row.st.admissionNo, invoice: row.inv.number, term: row.term.name,
          paidAt: row.p.clearedAt!.toLocaleString(loc, { timeZone: "Africa/Kampala", dateStyle: "medium", timeStyle: "short" }),
          method: `${METHOD[row.p.method] ? t(METHOD[row.p.method]) : row.p.method}${row.p.providerRef ? ` · ${row.p.providerRef}` : ""}`,
          lines: row.inv.lines, discount: row.inv.discount, amount: row.p.amount, totals,
          recordedBy: by?.name ?? null, code: receiptCode(row.p.id, receiptSecret()), verifyUrl: `${base.replace(/^https?:\/\//, "")}/verify` }} />
    </div>
  );
}
