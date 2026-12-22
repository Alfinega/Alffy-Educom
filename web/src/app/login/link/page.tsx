import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, Submit } from "@/components/action-form";
import { openEmailLink } from "../actions";

export const metadata: Metadata = { title: "Sign in to EDUCOM" };

/** Where the emailed sign-in link lands (C-EDU-050). Pressing Continue signs in; just opening the page doesn't use the link. */
export default async function LinkPage({ searchParams }: PageProps<"/login/link">) {
  const token = (await searchParams).token;
  const t = typeof token === "string" ? token.slice(0, 200) : "";
  return (
    <main className="grid min-h-screen place-items-center bg-gradient-to-br from-brand-50 to-stone-100 p-6">
      <div className="w-full max-w-sm text-center">
        <h1 className="h1">Sign in to EDUCOM</h1>
        {t ? (
          <ActionForm action={openEmailLink} className="card mt-6 space-y-4">
            <input type="hidden" name="token" value={t} />
            <p className="text-sm">Press Continue to finish signing in on this device.</p>
            <Submit className="btn w-full">Continue</Submit>
          </ActionForm>
        ) : <p className="muted mt-4">This link isn&apos;t complete. Ask for a new one.</p>}
        <p className="mt-4 text-sm"><Link className="underline" href="/login/email">Ask for a new link</Link></p>
      </div>
    </main>
  );
}
