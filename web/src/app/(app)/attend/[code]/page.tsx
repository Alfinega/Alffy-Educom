import type { Metadata } from "next";
import { requireCtx } from "@/lib/auth";
import { describeCode } from "@/lib/qr-attendance";
import { CheckIn } from "./check-in";

export const metadata: Metadata = { title: "Check in" };

export default async function Attend({ params }: PageProps<"/attend/[code]">) {
  const ctx = await requireCtx();
  const { code } = await params;
  const info = await describeCode(ctx, decodeURIComponent(code));
  return (
    <div className="mx-auto max-w-md space-y-4">
      <h1 className="h1">Check in</h1>
      {!info ? <div className="card muted">That code isn&apos;t an EDUCOM register for {ctx.school.name}. If you have more than one school, switch to the right one and scan again.</div>
        : !info.open ? <div className="card muted">The register for {info.className} has closed. Ask your teacher.</div>
        : <div className="card space-y-3"><p>Register for <strong>{info.className}</strong>, {ctx.school.name}.</p><CheckIn code={decodeURIComponent(code)} needsLocation={info.locationCheck} /></div>}
    </div>
  );
}
