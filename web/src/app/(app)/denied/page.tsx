import type { Metadata } from "next";
import Link from "next/link";
import { requireCtx } from "@/lib/auth";
import { ErrorScreen } from "@/components/errors/error-screen";
import { BackButton } from "@/components/errors/error-actions";

export const metadata: Metadata = { title: "No access" };

/** Where pages send people whose role doesn't include them (requirePage in lib/auth.ts). */
export default async function Denied() {
  const ctx = await requireCtx();
  const many = ctx.allSchools.length > 1;
  return (
    <ErrorScreen code="Error 403" title="You don't have access to this" tone="warn"
      actions={<><Link href="/dashboard" className="btn">Go to dashboard</Link><BackButton fallback="/dashboard" /></>}>
      <p>Your role at {ctx.school.name} doesn&apos;t include this page. If you think it should, ask your Institution Admin to update your role.</p>
      {many && <p>You belong to more than one school. If this is for another school, switch to that school first.</p>}
      {ctx.switchedOff.length > 0 && <p className="text-amber-800">Some features are switched off right now: {ctx.switchedOff.map((k) => k.feature).join(", ")}.</p>}
    </ErrorScreen>
  );
}
