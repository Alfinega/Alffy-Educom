"use server";
import { revalidatePath } from "next/cache";
import { attempt } from "@/lib/action";
import { requirePerm } from "@/lib/auth";
import { UserError } from "@/lib/errors";
import { flag, formId, many, optionalId, readForm, text } from "@/lib/form";
import { deleteScale, saveScale } from "@/lib/grade-scales-admin";
import { parseBands } from "@/lib/grade-scales";
import type { FormState } from "@/components/action-form";
import { z } from "zod";

/* Grade scales by class level (C-EDU-120). The rules are in lib/grade-scales-admin.ts, which the API uses too. */

const regradedLine = (n: number) => (n ? ` ${n} saved marks show a new letter grade.` : "");

export async function saveGradeScale(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("settings.manage");
    const v = readForm(fd, { id: optionalId, name: text(200), passMark: z.coerce.number("The pass mark must be 0 to 100."), bands: text(4000), levels: many(formId, 60) });
    const b = parseBands(v.bands);
    if ("error" in b) throw new UserError(b.error);
    const r = await saveScale(ctx, { id: v.id ?? null, name: v.name, passMark: v.passMark, bands: b.bands, levelIds: v.levels });
    revalidatePath("/", "layout");
    return `Grade scale saved.${regradedLine(r.regraded)}`;
  });
}

export async function removeGradeScale(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("settings.manage");
    const v = readForm(fd, { id: formId, sure: flag });
    if (!v.sure) throw new UserError("Tick the box first. The classes on this scale go back to the school's own scale.");
    const r = await deleteScale(ctx, v.id);
    revalidatePath("/", "layout");
    return `Grade scale removed.${regradedLine(r.regraded)}`;
  });
}
