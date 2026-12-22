import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireCtx } from "@/lib/auth";
import { aiConfigured, aiPlatform } from "@/lib/ai";
import { DEFAULT_MODEL } from "@/lib/ai-rules";
import { QuickForm } from "@/components/quick-form";
import { savePlatformAiAction } from "../../ai/actions";

export const metadata: Metadata = { title: "AI workspace switch" };

/** EDUCOM-wide switch for the AI workspace (C-EDU-091). System Masters only. */
export default async function PlatformAi() {
  const ctx = await requireCtx();
  if (ctx.user.systemRole !== "system_master") redirect("/dashboard");
  const p = await aiPlatform();
  return (
    <div className="space-y-4">
      <h1 className="h1">AI workspace switch</h1>
      <p className="muted">The AI workspace sends what people type to Anthropic&apos;s Claude API, outside Uganda. It runs only when EDUCOM has an API key, this switch is on, and a school turns it on for its staff, students or parents. Students whose records may not leave Uganda can&apos;t use it.</p>
      <p className="text-sm" data-testid="ai-key">API key: {aiConfigured() ? "set" : "not set (add ANTHROPIC_API_KEY to the server's settings)"}</p>
      <QuickForm action={savePlatformAiAction} cols={2} reset={false} submit="Save" fields={[
        { name: "enabled", label: "Switch the AI workspace on for EDUCOM", type: "checkbox", defaultValue: p.enabled ? 1 : 0 },
        { name: "model", label: `Model (blank = ${DEFAULT_MODEL})`, defaultValue: p.model ?? "", placeholder: DEFAULT_MODEL },
      ]} />
    </div>
  );
}
