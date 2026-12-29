import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireCtx } from "@/lib/auth";
import { callbackUrl, configured, githubKeys, googleKeys } from "@/lib/office/links-api";
import { googleAppId } from "@/lib/office/links-rules";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Drive and GitHub keys") };
}

/** What EDUCOM still needs before anyone can link Google Drive or GitHub (C-EDU-131). System Masters only. Says whether a key is set, never what it is. */
export default async function LinkKeys() {
  const { t } = await getT();
  const ctx = await requireCtx();
  if (ctx.user.systemRole !== "system_master") redirect("/dashboard");
  const g = googleKeys(), h = githubKeys();
  const rows = [
    { name: "Google Drive", on: configured("google"), back: callbackUrl("google"), where: "console.cloud.google.com", keys: [["GOOGLE_DRIVE_CLIENT_ID", !!googleAppId(g.id)], ["GOOGLE_DRIVE_CLIENT_SECRET", !!g.secret], ["GOOGLE_PICKER_API_KEY", !!g.picker]] as [string, boolean][] },
    { name: "GitHub", on: configured("github"), back: callbackUrl("github"), where: "github.com/organizations/Alfinega/settings/apps", keys: [["GITHUB_APP_CLIENT_ID", !!h.id], ["GITHUB_APP_CLIENT_SECRET", !!h.secret], ["GITHUB_APP_SLUG", !!h.slug]] as [string, boolean][] },
  ];
  return (
    <div className="space-y-4">
      <h1 className="h1">{t("Drive and GitHub keys")}</h1>
      <p className="muted">{t("Linking stays hidden from every school until these keys are in the server's settings. Each service switches on by itself once its three keys are set.")}</p>
      {rows.map((r) => (
        <section key={r.name} className="card space-y-2 text-sm" data-testid={`keys-${r.name}`}>
          <h2 className="h2">{r.name}: {r.on ? t("on") : t("off")}</h2>
          <p>{t("Made at:")}{" "}<span className="font-mono">{r.where}</span></p>
          <p>{t("Return address to register there:")}{" "}<span className="break-all font-mono">{r.back}</span></p>
          <ul className="space-y-1">{r.keys.map(([k, ok]) => <li key={k}><span className="font-mono">{k}</span>: {ok ? t("set") : t("not set")}</li>)}</ul>
        </section>
      ))}
    </div>
  );
}
