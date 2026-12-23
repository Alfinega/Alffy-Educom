"use client";
import { ActionForm, Submit } from "@/components/action-form";
import { autoFill, deleteSlot, saveSlot } from "./actions";
import { useT } from "@/lib/i18n-client";

type Opt = { id: string; label: string };

export function SlotForm({ termId, streamId, periods, subjects, teachers }: { termId: string; streamId: string; periods: number; subjects: Opt[]; teachers: Opt[] }) {
  const t = useT();
  return (
    <ActionForm action={saveSlot} className="card grid gap-3 sm:grid-cols-6">
      <input type="hidden" name="termId" value={termId} />
      <input type="hidden" name="streamId" value={streamId} />
      <div><label className="label">{t("Day")}</label>
        <select name="day" className="input">{["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"].map((d, i) => <option key={d} value={i + 1}>{d}</option>)}</select></div>
      <div><label className="label">{t("Period")}</label>
        <select name="period" className="input">{Array.from({ length: periods }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select></div>
      <div><label className="label">{t("Subject")}</label>
        <select name="subjectId" className="input" required><option value="">{t("Choose…")}</option>{subjects.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></div>
      <div><label className="label">{t("Teacher")}</label>
        <select name="teacherId" className="input"><option value="">{t("None yet")}</option>{teachers.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></div>
      <div><label className="label">{t("Room")}</label><input name="room" className="input" placeholder={t("e.g. Lab 1")} /></div>
      <div className="flex items-end"><Submit>{t("Add or replace")}</Submit></div>
    </ActionForm>
  );
}

export function DeleteSlot({ id }: { id: string }) {
  return (
    <ActionForm action={deleteSlot} className="inline">
      <input type="hidden" name="id" value={id} />
      <Submit className="text-[10px] text-stone-400 hover:text-red-600">remove</Submit>
    </ActionForm>
  );
}

export function AutoFill({ termId, streamId }: { termId: string; streamId: string }) {
  const t = useT();
  return (
    <ActionForm action={autoFill}>
      <input type="hidden" name="termId" value={termId} />
      <input type="hidden" name="streamId" value={streamId} />
      <Submit className="btn-secondary">{t("Auto-fill this class")}</Submit>
    </ActionForm>
  );
}
