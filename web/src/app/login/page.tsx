import type { Metadata } from "next";
import { ActionForm, Submit } from "@/components/action-form";
import { redirect } from "next/navigation";
import Link from "next/link";
import { getCtx } from "@/lib/auth";
import { login } from "./actions";
import { BrandLogo } from "@/components/brand-logo";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ ended?: string }> }) {
  if (await getCtx()) redirect("/start");
  const ended = (await searchParams).ended === "1";
  return (
    <main className="grid min-h-screen place-items-center bg-gradient-to-br from-brand-50 to-stone-100 p-6">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <Link href="/" className="mx-auto mb-3 block w-fit" aria-label="EDUCOM home"><BrandLogo size={56} className="rounded-xl" /></Link>
          <h1 className="h1">Sign in to EDUCOM</h1>
          <p className="muted mt-1">One account for every school you belong to.</p>
        </div>
        {ended && (
          <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900" role="status" data-educom-error="session-ended">
            <b>Your session ended.</b> For your safety you&apos;ve been signed out. Sign in again to carry on; anything saved on this device is still there.
          </div>
        )}
        <ActionForm action={login} className="card space-y-4">
          <div>
            <label className="label" htmlFor="email">Email</label>
            <input className="input" id="email" name="email" type="email" autoComplete="username" required />
          </div>
          <div>
            <label className="label" htmlFor="password">Password</label>
            <input className="input" id="password" name="password" type="password" autoComplete="current-password" required />
          </div>
          <Submit className="btn w-full">Sign in</Submit>
        </ActionForm>
        <p className="muted mt-4 text-center text-xs">New to EDUCOM? <Link href="/contact" className="font-medium text-brand-700 hover:underline">Book a demo for your school</Link></p>
        {process.env.NODE_ENV !== "production" && (
          <p className="muted mt-4 text-center text-xs">Demo: admin@demo.educom.test · password Educom-demo-2026</p>
        )}
      </div>
    </main>
  );
}
