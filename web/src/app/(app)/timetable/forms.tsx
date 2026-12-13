"use client";
import { ActionForm, Submit } from "@/components/action-form";
import { autoFill, deleteSlot, saveSlot } from "./actions";

type Opt = { id: string; label: string };

export function SlotForm({ termId, streamId, periods, subjects, teachers }: { termId: string; streamId: string; periods: number; subjects: Opt[]; teachers: Opt[] }) {
  return (
    <ActionForm action={saveSlot} className="card grid gap-3 sm:grid-cols-6">
      <input type="hidden" name="termId" value={termId} />
      <input type="hidden" name="streamId" value={streamId} />
      <div><label className="label">Day</label>
        <select name="day" className="input">{["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"].map((d, i) => <option key={d} value={i + 1}>{d}</option>)}</select></div>
      <div><label className="label">Period</label>
        <select name="period" className="input">{Array.from({ length: periods }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select></div>
      <div><label className="label">Subject</label>
        <select name="subjectId" className="input" required><option value="">Choose…</option>{subjects.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></div>
      <div><label className="label">Teacher</label>
        <select name="teacherId" className="input"><option value="">None yet</option>{teachers.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></div>
      <div><label className="label">Room</label><input name="room" className="input" placeholder="e.g. Lab 1" /></div>
      <div className="flex items-end"><Submit>Add or replace</Submit></div>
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
  return (
    <ActionForm action={autoFill}>
      <input type="hidden" name="termId" value={termId} />
      <input type="hidden" name="streamId" value={streamId} />
      <Submit className="btn-secondary">Auto-fill this class</Submit>
    </ActionForm>
  );
}
