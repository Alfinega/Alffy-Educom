import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCtx } from "@/lib/auth";
import { API_SCOPES, type ApiScope } from "@/lib/api-scopes";
import { parseScopes } from "@/lib/oauth/rules";
import { readClient, readRequest } from "@/lib/oauth/server";
import { getT } from "@/lib/i18n";
import { answerConsent } from "./actions";
import { grantableScopes } from "./grantable";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Connect Claude to EDUCOM"), robots: { index: false } };
}

/** The consent page for Claude's connector (C-EDU-107): who is connecting, to which school, and what Claude may do. */
export default async function Consent({ searchParams }: { searchParams: Promise<{ req?: string; error?: string; none?: string }> }) {
  const { t } = await getT();
  const sp = await searchParams;
  const shell = (body: React.ReactNode) => (
    <main className="grid min-h-screen place-items-center bg-gradient-to-br from-brand-50 to-stone-100 p-6 dark:from-stone-950 dark:to-stone-900">
      <div className="w-full max-w-lg space-y-4">{body}</div>
    </main>
  );
  const req = sp.req ? readRequest(sp.req) : null;
  const client = req ? readClient(req.c) : null;
  if (sp.error || !req || !client) {
    return shell(<div className="card space-y-3" data-testid="oauth-error">
      <h1 className="h1">{t("Claude couldn't connect")}</h1>
      <p>{t(sp.error ?? "This sign-in has expired. Start again from Claude.")}</p>
      <Link href="/start" className="btn-secondary inline-block">{t("Go to EDUCOM")}</Link>
    </div>);
  }
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  if (ctx.impersonation) return shell(<div className="card"><p>{t("Claude can't be connected during a support session.")}</p></div>);
  const can = grantableScopes(ctx);
  const asked = parseScopes(req.sc).filter((x) => can.includes(x));
  const checked = new Set<ApiScope>(asked.length ? asked : can.filter((x) => x.endsWith(":read")));
  const host = new URL(req.r).hostname;
  const reads = can.filter((x) => x.endsWith(":read")), writes = can.filter((x) => !x.endsWith(":read"));
  const box = (sc: ApiScope) => (
    <label key={sc} className="flex items-start gap-2 py-1 text-sm">
      <input type="checkbox" name="scopes" value={sc} defaultChecked={checked.has(sc)} className="mt-1" />
      <span>{t(API_SCOPES[sc].label)} <code className="muted text-xs">{sc}</code></span>
    </label>
  );
  return shell(<form action={answerConsent} className="card space-y-4" data-testid="oauth-consent">
    <input type="hidden" name="req" value={sp.req} />
    <div>
      <h1 className="h1">{t("Connect Claude to EDUCOM")}</h1>
      <p className="muted mt-1">{t("Claude will act as you at {school}, only within what your role allows. Every change it makes is logged under your name.").replace("{school}", ctx.school.name)}</p>
    </div>
    <p className="text-sm">{t("Signed in as")} <strong>{ctx.user.name}</strong> · {t("Returns to")} <strong>{host}</strong></p>
    {sp.none && <p className="rounded border border-amber-300 bg-amber-50 p-2 text-sm dark:border-amber-700 dark:bg-amber-950">{t("Tick at least one thing Claude may do.")}</p>}
    <fieldset><legend className="label">{t("Claude may read")}</legend>{reads.map(box)}</fieldset>
    {writes.length > 0 && <fieldset><legend className="label">{t("Claude may change (only tick what you need)")}</legend>{writes.map(box)}</fieldset>}
    <p className="muted text-xs">{t("Claude gets a key that lasts 90 days. Your school's admins can see and revoke it under Developer API.")}</p>
    <div className="flex gap-2">
      <button className="btn" name="answer" value="approve">{t("Allow")}</button>
      <button className="btn-secondary" name="answer" value="deny" formNoValidate>{t("Cancel")}</button>
    </div>
  </form>);
}
