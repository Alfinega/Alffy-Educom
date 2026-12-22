import type { Metadata } from "next";
import Link from "next/link";
import { eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { getCtx } from "@/lib/auth";
import { idParam } from "@/lib/ids";
import { ActionForm, Submit } from "@/components/action-form";
import { answerQr } from "./actions";

export const metadata: Metadata = { title: "Sign in on a computer" };

/** What the phone opens after scanning a computer's QR code (C-EDU-053). */
export default async function QrApprove({ params }: { params: Promise<{ id: string }> }) {
  const id = idParam((await params).id);
  const ctx = await getCtx();
  const row = await db.query.qrSignIns.findFirst({ where: eq(s.qrSignIns.id, id) });
  const open = row && row.status === "pending" && row.expiresAt > new Date();
  return (
    <main className="mx-auto grid min-h-screen max-w-md place-items-center p-6">
      <div className="card w-full space-y-4">
        <h1 className="h1">Sign in on a computer?</h1>
        {!ctx ? (
          <><p>Sign in to EDUCOM on this phone first, then scan the code on the computer again.</p><Link className="btn" href="/login">Sign in on this phone</Link></>
        ) : ctx.impersonation ? (
          <p>This is a support session, so it can&apos;t sign a computer in.</p>
        ) : !open ? (
          <p>{row?.status === "approved" || row?.status === "used" ? "This code has already been approved." : "This code has expired or was refused. Show a new one on the computer."}</p>
        ) : (
          <>
            <p>A computer wants to sign in to EDUCOM as <b>{ctx.user.name}</b>:</p>
            <p className="rounded-lg bg-stone-100 px-3 py-2 text-sm">{row.device ?? "Unknown device"}{row.ip ? ` · ${row.ip}` : ""}</p>
            <p className="text-sm"><b>Only approve if you are at that computer and opened EDUCOM on it yourself.</b> If someone sent you this code or asked you to scan it, refuse it: they are trying to get into your account.</p>
            <ActionForm action={answerQr} className="space-y-3">
              <input type="hidden" name="id" value={row.id} />
              <p className="text-sm">Tap the number shown on the computer:</p>
              <div className="flex gap-2">{row.choices.map((n) => <Submit key={n} name="pick" value={String(n)} className="btn flex-1 text-lg">{String(n)}</Submit>)}</div>
              <Submit name="pick" value="deny" className="btn-secondary w-full">It wasn&apos;t me, refuse</Submit>
            </ActionForm>
          </>
        )}
      </div>
    </main>
  );
}
