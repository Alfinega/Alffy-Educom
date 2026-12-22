import type { Metadata } from "next";
import Link from "next/link";
import { requireCtx } from "@/lib/auth";
import { aiStatus, listConversations, schoolAi } from "@/lib/ai";
import { AI_MODE_LABEL, type AiMode } from "@/lib/ai-rules";
import { QuickForm } from "@/components/quick-form";
import { AskBox } from "./ask-box";
import { saveSchoolAiAction } from "./actions";

export const metadata: Metadata = { title: "AI workspace" };
const when = (d: Date) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Kampala" }).format(d);

/** AI workspace (C-EDU-091): assistant, writing help and tutor. */
export default async function Ai() {
  const ctx = await requireCtx();
  const [st, convs] = await Promise.all([aiStatus(ctx), listConversations(ctx)]);
  const admin = ctx.perms.has("settings.manage"), cfg = schoolAi(ctx);
  return (
    <div className="space-y-5">
      <div><h1 className="h1">AI workspace</h1><p className="muted">An assistant, help with writing, and a tutor that explains step by step. It can&apos;t see school records or act in EDUCOM.</p></div>
      {st.refusal ? <p className="rounded border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-700 dark:bg-amber-950" data-testid="ai-off">{st.refusal}</p>
        : <><AskBox /><p className="muted text-xs">{st.used} of {st.limit} questions used in the last 24 hours. What you write goes to the AI service outside Uganda; don&apos;t include anyone&apos;s personal details. Rude words are hidden and threats are blocked.</p></>}
      {convs.length > 0 && <section className="space-y-2"><h2 className="h2">Your conversations</h2>
        <ul className="card divide-y divide-stone-200 p-0 dark:divide-stone-800" data-testid="ai-list">{convs.map((c) => <li key={c.id}><Link href={`/ai/${c.id}`} className="flex flex-wrap gap-x-3 px-4 py-2 hover:bg-stone-50 dark:hover:bg-stone-900"><span className="flex-1 truncate">{c.title}</span><span className="muted text-xs">{AI_MODE_LABEL[c.mode as AiMode]} · {when(c.updatedAt)}</span></Link></li>)}</ul></section>}
      {admin && <QuickForm action={saveSchoolAiAction} title="Who at this school can use it" cols={4} reset={false} fields={[
        { name: "staff", label: "Staff", type: "checkbox", defaultValue: cfg.staff ? 1 : 0 },
        { name: "students", label: "Students", type: "checkbox", defaultValue: cfg.students ? 1 : 0 },
        { name: "parents", label: "Parents", type: "checkbox", defaultValue: cfg.parents ? 1 : 0 },
        { name: "dailyLimit", label: "Questions per person a day", type: "number", defaultValue: cfg.dailyLimit },
      ]} />}
    </div>
  );
}
