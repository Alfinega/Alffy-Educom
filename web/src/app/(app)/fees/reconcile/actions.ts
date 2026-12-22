"use server";
import { z } from "zod";
import { requirePerm } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { bookPayments } from "@/lib/statements";
import { reconcile, statementLines } from "@/lib/statement-rules";

const input = z.object({
  from: z.iso.date(), to: z.iso.date(),
  method: z.enum(["all", "bank", "mtn_momo", "airtel_money", "cash"]),
  rows: z.array(z.array(z.string().max(500)).max(40)).max(5001),
});

export type ReconcileResult =
  | { error: string }
  | { totals: { statement: number; book: number; matched: number }; matched: { line: number; date: string; amount: number; text: string; receiptNo: string | null; how: string }[]; unmatched: { line: number; date: string; amount: number; text: string }[]; missing: { receiptNo: string | null; amount: number; day: string; method: string }[] };

/** Matches statement rows read in the browser against cleared payments (C-EDU-044). The file itself never reaches the server or is kept. */
export async function reconcileStatement(raw: unknown): Promise<ReconcileResult> {
  let ctx: Awaited<ReturnType<typeof requirePerm>>;
  try { ctx = await requirePerm("fees.manage"); } catch { return { error: "You don't have permission to do that." }; }
  const v = input.safeParse(raw);
  if (!v.success) return { error: "That file couldn't be read. Use a CSV or Excel file with Date, Amount and Description columns, at most 5,000 rows." };
  if (v.data.to < v.data.from) return { error: "The To date is before the From date." };
  const { lines, problem } = statementLines(v.data.rows);
  if (problem) return { error: problem };
  const book = (await bookPayments(ctx.school.id, v.data.from, v.data.to)).filter((p) => v.data.method === "all" || p.method === v.data.method);
  const r = reconcile(lines, book);
  await audit(ctx, "fees.reconcile", "school", ctx.school.id, { from: v.data.from, to: v.data.to, method: v.data.method, lines: lines.length, matched: r.matched.length, unmatched: r.unmatched.length, missing: r.missing.length });
  return {
    totals: r.totals,
    matched: r.matched.map((m) => ({ ...m.line, receiptNo: m.payment.receiptNo, how: m.how })),
    unmatched: r.unmatched,
    missing: r.missing.map((p) => ({ receiptNo: p.receiptNo, amount: p.amount, day: p.day, method: p.method })),
  };
}
