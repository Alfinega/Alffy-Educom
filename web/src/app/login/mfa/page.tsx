import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ActionForm, Submit } from "@/components/action-form";
import { hasPendingTwoFactor } from "@/lib/auth";
import { logout, verifyMfa } from "../actions";
import { SignInPrompt } from "@/components/sign-in-prompt";

export const metadata: Metadata = { title: "Two-step sign-in" };

export default async function MfaPage() {
  if (!(await hasPendingTwoFactor())) redirect("/login");
  return (
    <main className="grid min-h-screen place-items-center bg-gradient-to-br from-brand-50 to-stone-100 p-6">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <h1 className="h1">Enter your code</h1>
          <p className="muted mt-1">Open your authenticator app and type the 6-digit code for EDUCOM.</p>
        </div>
        <ActionForm action={verifyMfa} className="card space-y-4">
          <div>
            <label className="label" htmlFor="code">Code</label>
            <input className="input text-center text-lg tracking-widest" id="code" name="code" inputMode="numeric" autoComplete="one-time-code" autoFocus required maxLength={24} />
            <p className="muted mt-1 text-xs">No access to your authenticator app? Type one of your backup codes instead.</p>
          </div>
          <Submit className="btn w-full">Verify</Submit>
        </ActionForm>
        <div className="my-4 flex items-center gap-3 text-xs text-stone-500"><span className="h-px flex-1 bg-stone-200" />or<span className="h-px flex-1 bg-stone-200" /></div>
        <SignInPrompt />
        <form action={logout} className="mt-4 text-center"><button className="text-xs text-stone-500">Cancel and sign out</button></form>
      </div>
    </main>
  );
}
