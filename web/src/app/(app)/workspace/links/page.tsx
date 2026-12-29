import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { requireCtx } from "@/lib/auth";
import { mayUseWorkspace } from "@/lib/workspace";
import { linkSettings, linkStatus } from "@/lib/office/links";
import { anyConfigured, installUrl } from "@/lib/office/links-api";
import { NOTE_COOKIE } from "@/lib/office/links-http";
import { PROVIDERS, PROVIDER_NAME, isProvider } from "@/lib/office/links-rules";
import { QuickForm, RowAction } from "@/components/quick-form";
import { fill, tMessage } from "@/lib/i18n-dict";
import { getT } from "@/lib/i18n";
import { saveLinkSettings, unlinkAccount } from "./actions";
import { DrivePicker } from "./open-linked";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Linked accounts") };
}
const day = (d: Date) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Africa/Kampala" }).format(d);

/** A person's own Google Drive and GitHub, linked to Office (C-EDU-131). */
export default async function LinkedAccounts({ searchParams }: { searchParams: Promise<{ linked?: string }> }) {
  const { t } = await getT();
  const ctx = await requireCtx();
  if (!mayUseWorkspace(ctx)) redirect("/dashboard");
  const { linked } = await searchParams, note = linked === "no" ? (await cookies()).get(NOTE_COOKIE)?.value : null;
  const all = await linkStatus(ctx), admin = ctx.perms.has("settings.manage"), set = linkSettings(ctx);
  const sees = { google: t("EDUCOM sees only the files you pick and the files it saves for you. It can't list or read the rest of your Drive."), github: t("EDUCOM sees only the repositories you choose on GitHub. It can read and save files in them, and nothing else in your account.") };
  return (
    <div className="space-y-6">
      <div><h1 className="h1">{t("Linked accounts")}</h1><p className="muted">{t("Link your own Google Drive or GitHub to open files from there in Office, and save your Office files back.")}</p></div>
      {note && <p role="alert" className="text-sm text-red-700">{tMessage(t, note)}</p>}
      {isProvider(linked) && all.some((a) => a.provider === linked && a.account && !a.ended) && <p role="status" className="text-sm font-semibold text-green-800">{fill(t("%s is linked."), PROVIDER_NAME[linked])}</p>}
      {!anyConfigured() && <p className="card text-sm" data-testid="links-off">{t("Linking isn't switched on for EDUCOM yet.")}</p>}
      {all.map((a) => (
        <section key={a.provider} className="card space-y-3" data-testid={`link-${a.provider}`}>
          <h2 className="h2">{a.name}</h2>
          <p className="muted text-sm">{sees[a.provider]}</p>
          {a.account && <p className="text-sm">{fill(t("Linked to %s since %s."), a.account, day(a.linkedAt!))}</p>}
          {a.ended && <p className="text-sm text-amber-800">{t("This link has ended. Link it again to carry on.")}</p>}
          {a.refusal ? <p className="text-sm">{tMessage(t, a.refusal)}</p> : (
            <>
              {/* A plain link: the next page is on Google's or GitHub's own site. */}
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
              {(!a.account || a.ended) && <a className="btn inline-block" href={`/api/links/${a.provider}/start`}>{a.account ? fill(t("Link %s again"), a.name) : fill(t("Link %s"), a.name)}</a>}
              {a.account && !a.ended && a.provider === "google" && <DrivePicker />}
              {a.account && !a.ended && a.provider === "github" && <div className="flex flex-wrap gap-2"><Link className="btn" href="/workspace/links/github">{t("See my repositories")}</Link><a className="btn-secondary" href={installUrl()} target="_blank" rel="noopener noreferrer">{t("Choose repositories on GitHub")}</a></div>}
            </>
          )}
          {a.account && <RowAction action={unlinkAccount} hidden={{ provider: a.provider }} label={fill(t("Unlink %s"), a.name)} />}
        </section>
      ))}
      <p className="muted text-sm">{t("Files you save there are outside EDUCOM: your school can't see, share or delete them. Don't save other people's personal details to your own account unless your school allows it.")}</p>
      {admin && (
        <QuickForm action={saveLinkSettings} title={t("Who at this school may link accounts")} cols={2} reset={false} submit={t("Save")} fields={PROVIDERS.flatMap((p) => [
          { name: `${p}_staff`, label: fill(t("%s for staff"), PROVIDER_NAME[p]), type: "checkbox" as const, defaultValue: set[p].staff ? 1 : 0 },
          { name: `${p}_students`, label: fill(t("%s for students aged 13 and over"), PROVIDER_NAME[p]), type: "checkbox" as const, defaultValue: set[p].students ? 1 : 0 },
        ])} />
      )}
    </div>
  );
}
