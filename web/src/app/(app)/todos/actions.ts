"use server";
import { revalidatePath } from "next/cache";
import { requirePerm } from "@/lib/auth";
import { attempt } from "@/lib/action";
import { addTodo, deleteTodo, setTodoDone, updateTodo, type TodoInput } from "@/lib/todos";
import type { FormState } from "@/components/action-form";

const uuidOrNull = (v: FormDataEntryValue | null) => (typeof v === "string" && /^[0-9a-f-]{36}$/.test(v) ? v : null);
const input = (fd: FormData): TodoInput => ({
  title: String(fd.get("title") ?? ""), notes: String(fd.get("notes") ?? ""),
  dueOn: typeof fd.get("dueOn") === "string" && fd.get("dueOn") !== "" ? String(fd.get("dueOn")) : null,
  slotId: uuidOrNull(fd.get("slotId")), eventId: uuidOrNull(fd.get("eventId")),
});
const refresh = () => { revalidatePath("/todos"); revalidatePath("/timetable"); revalidatePath("/events"); };

export async function saveTodo(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("announce.view");
    const id = uuidOrNull(fd.get("id"));
    if (id) await updateTodo(ctx, id, input(fd)); else await addTodo(ctx, input(fd));
    refresh();
    return id ? "To-do saved." : "To-do added.";
  });
}

export async function tickTodo(fd: FormData) {
  const ctx = await requirePerm("announce.view");
  const id = uuidOrNull(fd.get("id"));
  if (id) await setTodoDone(ctx, id, fd.get("done") === "1");
  refresh();
}

export async function removeTodo(fd: FormData) {
  const ctx = await requirePerm("announce.view");
  const id = uuidOrNull(fd.get("id"));
  if (id) await deleteTodo(ctx, id);
  refresh();
}
