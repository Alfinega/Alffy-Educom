import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, Submit } from "@/components/action-form";
import { openEmailLink } from "../actions";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Sign in to EDUCOM") };
}

/** Where the emailed sign-in link lands (C-EDU-050). Pressing Continue signs in; just opening the page doesn't use the link. */
export default async function LinkPage({ searchParams }: PageProps<"/login/link">) {
  const { t } = await getT();
  const token = (await searchParams).token;
  const tok = typeof token === "string" ? token.slice(0, 200) : "";
  return (
    <main className="grid min-h-screen place-items-center bg-gradient-to-br from-brand-50 to-stone-100 p-6">
      <div className="w-full max-w-sm text-center">
        <h1 className="h1">{t("Sign in to EDUCOM")}</h1>
        {tok ? (
          <ActionForm action={openEmailLink} className="card mt-6 space-y-4">
            <input type="hidden" name="token" value={tok} />
            <p className="text-sm">{t("Press Continue to finish signing in on this device.")}</p>
            <Submit className="btn w-full">{t("Continue")}</Submit>
          </ActionForm>
        ) : <p className="muted mt-4">{t("This link isn't complete. Ask for a new one.")}</p>}
        <p className="mt-4 text-sm"><Link className="underline" href="/login/email">{t("Ask for a new link")}</Link></p>
      </div>
    </main>
  );
}
