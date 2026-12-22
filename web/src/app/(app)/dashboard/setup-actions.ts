"use server";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePerm } from "@/lib/auth";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { flag, readField } from "@/lib/form";
import type { FormState } from "@/components/action-form";

/** Hides the setup checklist from the dashboard, or brings it back (C-EDU-070). */
export async function setChecklistHidden(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("settings.manage");
    const hide = readField(fd, "hide", flag);
    const settings = { ...ctx.school.settings };
    if (hide) settings.onboarding = { hiddenAt: new Date().toISOString(), hiddenBy: ctx.user.id };
    else delete settings.onboarding;
    await db.update(s.schools).set({ settings }).where(eq(s.schools.id, ctx.school.id));
    await audit(ctx, hide ? "setup.checklist_hide" : "setup.checklist_show", "school", ctx.school.id);
    revalidatePath("/dashboard");
    return hide ? "Checklist hidden. You can bring it back from Settings." : "Checklist showing on the dashboard.";
  });
}
