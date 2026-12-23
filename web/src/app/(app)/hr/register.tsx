"use client";
import { ActionForm, Submit, type FormState } from "@/components/action-form";
import { useT } from "@/lib/i18n-client";

export function StaffRegister({ action, date, rows }: { action: (s: FormState, fd: FormData) => Promise<FormState>; date: string; rows: { id: string; name: string; sub: string; status: string }[] }) {
  const t = useT();
  return (
    <ActionForm action={action} className="card space-y-3">
      <input type="hidden" name="date" value={date} />
      <table className="table"><tbody>{rows.map((r) => (
        <tr key={r.id}><td><div className="font-medium">{r.name}</div><div className="text-xs capitalize text-stone-500">{r.sub.replace("_", " ")}</div></td>
          <td><select name={`m.${r.id}`} defaultValue={r.status || "present"} className="input w-auto py-1 text-sm">
            {["present", "late", "absent", "excused"].map((v) => <option key={v} value={v}>{v}</option>)}</select></td></tr>
      ))}</tbody></table>
      <Submit>{t("Save staff attendance")}</Submit>
    </ActionForm>
  );
}
