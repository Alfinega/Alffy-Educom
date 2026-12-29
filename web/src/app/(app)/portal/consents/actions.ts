"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { attempt } from "@/lib/action";
import { requirePerm } from "@/lib/auth";
import type { FormState } from "@/components/action-form";
import { answersFrom, isConsentField, type ConsentField } from "@/lib/consent-rules";
import { answerConsents } from "@/lib/consents";
import { getT } from "@/lib/i18n";

const done = () => { revalidatePath("/portal/consents"); revalidatePath("/portal"); };

/** A parent answers or confirms the questions for one child, signed in as themselves (C-EDU-133). */
export async function confirmConsents(_: FormState, fd: FormData): Promise<FormState> {
  const { t, locale } = await getT();
  return attempt(async () => {
    const ctx = await requirePerm("portal");
    const o = Object.fromEntries(fd);
    const r = await answerConsents(ctx, z.uuid().parse(o.studentId), answersFrom(o), { language: locale });
    done();
    return r.requested.length ? t("Saved. The school has your request and must answer it.") : t("Saved, with your name and today's date.");
  });
}

/** One answer changed later (C-EDU-029). */
export async function changeConsent(fd: FormData) {
  const ctx = await requirePerm("portal");
  const v = z.object({ studentId: z.uuid(), field: z.string().refine(isConsentField), value: z.enum(["yes", "no"]) }).safeParse(Object.fromEntries(fd));
  if (!v.success) return;
  await attempt(async () => { await answerConsents(ctx, v.data.studentId, { [v.data.field as ConsentField]: v.data.value === "yes" }, { language: (await getT()).locale }); });
  done();
}
