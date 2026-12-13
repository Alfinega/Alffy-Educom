import Link from "next/link";
import { requireCtx } from "@/lib/auth";

export default async function Denied() {
  const ctx = await requireCtx();
  return (
    <div className="card mx-auto mt-12 max-w-md text-center">
      <h1 className="h1">No access</h1>
      <p className="muted mt-2">Your role at this school doesn&apos;t include this page. If you think it should, ask your Institution Admin.</p>
      {ctx.switchedOff.length > 0 && <p className="mt-2 text-sm text-amber-800">Some features are switched off right now: {ctx.switchedOff.map((k) => k.feature).join(", ")}.</p>}
      <Link href="/start" className="btn mt-4">Back to start</Link>
    </div>
  );
}
