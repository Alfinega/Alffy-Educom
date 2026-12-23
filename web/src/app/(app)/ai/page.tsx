import type { Metadata } from "next";
import Link from "next/link";
import { requireCtx } from "@/lib/auth";
import { aiStatus, listConversations, schoolAi } from "@/lib/ai";
import { AI_MODE_LABEL, type AiMode } from "@/lib/ai-rules";
import { QuickForm } from "@/components/quick-form";
import { CopyButton } from "@/components/copy-button";
import { AskBox } from "./ask-box";
import { saveSchoolAiAction } from "./actions";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("AI workspace") };
}
const MCP_URL = `${(process.env.BETTER_AUTH_URL || "https://educom.alfinega.com").replace(/\/$/, "")}/api/mcp`;
const when = (d: Date) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Kampala" }).format(d);

/** AI workspace (C-EDU-091): assistant, writing help and tutor. */
export default async function Ai() {
  const { t } = await getT();
  const ctx = await requireCtx();
  const [st, convs] = await Promise.all([aiStatus(ctx), listConversations(ctx)]);
  const admin = ctx.perms.has("settings.manage"), cfg = schoolAi(ctx);
  return (
    <div className="space-y-5">
      <div><h1 className="h1">{t("AI workspace")}</h1><p className="muted">{t("An assistant, help with writing, and a tutor that explains step by step. It can't see school records or act in EDUCOM.")}</p></div>
      {st.refusal ? <p className="rounded border border-amber-300 bg-amber-50 p-3 text-sm" data-testid="ai-off">{st.refusal}</p>
        : <><AskBox /><p className="muted text-xs">{st.used} of {st.limit}{" "}{t("questions used in the last 24 hours. What you write goes to the AI service outside Uganda; don't include anyone's personal details. Rude words are hidden and threats are blocked.")}</p></>}
      {convs.length > 0 && <section className="space-y-2"><h2 className="h2">{t("Your conversations")}</h2>
        <ul className="card divide-y divide-stone-200 p-0" data-testid="ai-list">{convs.map((c) => <li key={c.id}><Link href={`/ai/${c.id}`} className="flex flex-wrap gap-x-3 px-4 py-2 hover:bg-stone-50"><span className="flex-1 truncate">{c.title}</span><span className="muted text-xs">{AI_MODE_LABEL[c.mode as AiMode]} · {when(c.updatedAt)}</span></Link></li>)}</ul></section>}
      <section className="card space-y-2" data-testid="ai-claude">
        <h2 className="h2">{t("Use EDUCOM from Claude")}</h2>
        <p className="text-sm">{t("Connect Claude to EDUCOM and it can look up records and do work for you, only within what your role allows. Every change it makes is logged under your name.")}</p>
        <ol className="list-decimal space-y-1 ps-5 text-sm">
          <li>{t("In Claude, open Settings, then Connectors, and choose Add custom connector.")}</li>
          <li>{t("Name it EDUCOM and paste this address:")}
            <span className="mt-1 flex flex-wrap items-center gap-2"><code dir="ltr" className="select-all break-all rounded border border-stone-300 bg-stone-100 px-2 py-1 font-mono text-xs text-ink">{MCP_URL}</code><CopyButton text={MCP_URL} label={t("Copy")} /></span></li>
          <li>{t("Claude opens EDUCOM's sign-in. Tick what Claude may do and press Allow.")}</li>
        </ol>
        <Link href="/developers#mcp" className="text-sm underline">{t("More ways to connect AI agents")}</Link>
      </section>
      {admin && <QuickForm action={saveSchoolAiAction} title={t("Who at this school can use it")} cols={4} reset={false} fields={[
        { name: "staff", label: t("Staff"), type: "checkbox", defaultValue: cfg.staff ? 1 : 0 },
        { name: "students", label: t("Students"), type: "checkbox", defaultValue: cfg.students ? 1 : 0 },
        { name: "parents", label: t("Parents"), type: "checkbox", defaultValue: cfg.parents ? 1 : 0 },
        { name: "dailyLimit", label: t("Questions per person a day"), type: "number", defaultValue: cfg.dailyLimit },
      ]} />}
    </div>
  );
}
