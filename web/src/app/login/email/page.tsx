import type { Metadata } from "next";
import Link from "next/link";
import { EmailSignIn } from "./forms";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Sign in by email") };
}

/** Sign in with a code or a link sent by email, instead of a password (C-EDU-050). */
export default async function EmailSignInPage() {
  const { t } = await getT();
  return (
    <main className="grid min-h-screen place-items-center bg-gradient-to-br from-brand-50 to-stone-100 p-6">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <h1 className="h1">{t("Sign in by email")}</h1>
          <p className="muted mt-1">{t("We'll email you a 6-digit code, or a link, instead of asking for your password.")}</p>
        </div>
        <EmailSignIn />
        <p className="muted mt-4 text-center text-xs">{t("If your account uses two-step sign-in, or your role needs it, sign in with your password and code instead.")}</p>
        <p className="mt-4 text-center text-sm"><Link className="underline" href="/login">{t("Back to sign in with a password")}</Link></p>
      </div>
    </main>
  );
}
