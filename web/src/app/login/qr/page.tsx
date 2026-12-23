import type { Metadata } from "next";
import Link from "next/link";
import { QrSignIn } from "./qr-sign-in";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Sign in with a QR code") };
}

export default async function QrPage() {
  const { t } = await getT();
  return (
    <main className="grid min-h-screen place-items-center bg-gradient-to-br from-brand-50 to-stone-100 p-6">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <h1 className="h1">{t("Sign in with a QR code")}</h1>
          <p className="muted mt-1">{t("Use your phone instead of typing your password on this computer.")}</p>
        </div>
        <QrSignIn />
        <p className="mt-4 text-center text-sm"><Link className="underline" href="/login">{t("Back to sign in with a password")}</Link></p>
      </div>
    </main>
  );
}
