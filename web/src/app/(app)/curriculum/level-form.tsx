"use client";
import { ActionForm, Submit, type FormState } from "@/components/action-form";
import { useT } from "@/lib/i18n-client";

/** One class level's curriculum picker on a table row. */
export function LevelCurriculumForm({ action, levelId, value, options }: {
  action: (s: FormState, fd: FormData) => Promise<FormState>; levelId: string; value: string; options: { value: string; label: string }[];
}) {
  const t = useT();
  return (
    <ActionForm action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="levelId" value={levelId} />
      <select name="curriculum" defaultValue={value} className="input w-auto py-1 text-sm" aria-label={t("Curriculum")}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <Submit className="btn-secondary btn-sm">{t("Save")}</Submit>
    </ActionForm>
  );
}
