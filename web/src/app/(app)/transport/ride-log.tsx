"use client";
import { ActionForm, Submit, type FormState } from "@/components/action-form";
import { useT } from "@/lib/i18n-client";

export function RideLog({ action, routeId, riders }: { action: (s: FormState, fd: FormData) => Promise<FormState>; routeId: string; riders: { id: string; name: string; stop: string }[] }) {
  const t = useT();
  if (!riders.length) return <p className="muted">{t("No riders yet.")}</p>;
  return (
    <ActionForm action={action} className="space-y-2">
      <input type="hidden" name="routeId" value={routeId} />
      <div className="grid gap-1 sm:grid-cols-2">{riders.map((r) => (
        <label key={r.id} className="flex items-center gap-2 text-sm"><input type="checkbox" name="studentId" value={r.id} defaultChecked /> {r.name} <span className="text-xs text-stone-500">{r.stop}</span></label>
      ))}</div>
      <div className="flex gap-2">
        <select name="event" className="input w-auto py-1 text-sm"><option value="boarded_am">{t("Boarded (morning)")}</option><option value="dropped_am">{t("Dropped at school")}</option><option value="boarded_pm">{t("Boarded (afternoon)")}</option><option value="dropped_pm">{t("Dropped home")}</option></select>
        <Submit className="btn-secondary btn-sm">{t("Log")}</Submit>
      </div>
    </ActionForm>
  );
}
