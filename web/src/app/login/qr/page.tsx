import type { Metadata } from "next";
import Link from "next/link";
import { QrSignIn } from "./qr-sign-in";

export const metadata: Metadata = { title: "Sign in with a QR code" };

export default function QrPage() {
  return (
    <main className="grid min-h-screen place-items-center bg-gradient-to-br from-brand-50 to-stone-100 p-6">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <h1 className="h1">Sign in with a QR code</h1>
          <p className="muted mt-1">Use your phone instead of typing your password on this computer.</p>
        </div>
        <QrSignIn />
        <p className="mt-4 text-center text-sm"><Link className="underline" href="/login">Back to sign in with a password</Link></p>
      </div>
    </main>
  );
}
