import type { Metadata } from "next";
import Link from "next/link";
import { requirePage } from "@/lib/auth";
import { todayUG } from "@/lib/queries";
import { ReconcileTool } from "./tool";

export const metadata: Metadata = { title: "Match a statement" };

/** Bank and mobile money statement matching (C-EDU-044). */
export default async function Reconcile() {
  const ctx = await requirePage("fees.manage");
  const today = todayUG();
  return (
    <div className="space-y-6">
      <div><Link href="/fees" className="text-sm text-stone-500">← Fees</Link><h1 className="h1">Match a statement</h1>
        <p className="muted">Check a bank or mobile money statement against the payments EDUCOM has cleared. Lines match by transaction or receipt number, or by one payment of the same amount within 3 days. The file is read on this device and isn&apos;t uploaded or kept.</p></div>
      <ReconcileTool cur={ctx.school.currency} from={`${today.slice(0, 7)}-01`} to={today} />
    </div>
  );
}
