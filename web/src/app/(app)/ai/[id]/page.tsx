import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCtx } from "@/lib/auth";
import { aiStatus, getConversation } from "@/lib/ai";
import { AI_MODE_LABEL } from "@/lib/ai-rules";
import { UserError } from "@/lib/errors";
import { RowAction } from "@/components/quick-form";
import { AskBox } from "../ask-box";
import { deleteConversationAction } from "../actions";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("AI conversation") };
}

export default async function AiConversation({ params }: { params: Promise<{ id: string }> }) {
  const { t } = await getT();
  const ctx = await requireCtx();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const c = await getConversation(ctx, id).catch((e) => { if (e instanceof UserError) return null; throw e; });
  if (!c) notFound();
  const st = await aiStatus(ctx);
  return (
    <div className="space-y-4">
      <p><Link href="/ai" className="text-sm underline">{t("AI workspace")}</Link></p>
      <div className="flex flex-wrap items-baseline justify-between gap-2"><h1 className="h1">{c.title}</h1><span className="muted text-sm">{AI_MODE_LABEL[c.mode]}</span></div>
      <ol className="space-y-3" data-testid="ai-thread">{c.messages.map((m) => (
        <li key={m.id} className={m.role === "user" ? "ms-8 rounded-lg bg-brand-50 p-3 dark:bg-stone-800" : "me-8 rounded-lg border border-stone-200 p-3 dark:border-stone-700"}>
          <p className="muted mb-1 text-xs">{m.role === "user" ? t("You") : "AI"}</p><p className="whitespace-pre-wrap" data-testid={`ai-${m.role}`}>{m.text}</p></li>))}</ol>
      {st.refusal ? <p className="muted text-sm">{st.refusal}</p> : <AskBox conversationId={c.id} mode={c.mode} />}
      <p className="muted text-xs">{t("AI answers can be wrong. Check anything important with your teacher or a trusted source.")}</p>
      <RowAction action={deleteConversationAction} hidden={{ id: c.id }} label={t("Delete conversation")} />
    </div>
  );
}
