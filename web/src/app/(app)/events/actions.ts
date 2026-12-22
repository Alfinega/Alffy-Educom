"use server";
import { revalidatePath } from "next/cache";
import { requirePerm } from "@/lib/auth";
import { attempt } from "@/lib/action";
import { eventSchema } from "@/lib/validation";
import { UserError } from "@/lib/errors";
import { addSchoolEvent, cancelSchoolEvent, rsvpSchoolEvent } from "@/lib/school-events-admin";
import type { FormState } from "@/components/action-form";
import { formId, optionalId, readField, tryReadForm } from "@/lib/form";
import { z } from "zod";

/** Adds an event to the school calendar and tells its audience in the app. */
export async function addEvent(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("announce.send");
    const v = eventSchema.parse(Object.fromEntries(fd));
    await addSchoolEvent(ctx, v, readField(fd, "campusId", optionalId) ?? null);
    revalidatePath("/events");
    return "Event added to the calendar.";
  });
}

/** Cancels an event (kept on record, shown as cancelled) and tells its audience. */
export async function cancelEvent(fd: FormData) {
  const ctx = await requirePerm("announce.send");
  const f = tryReadForm(fd, { id: formId });
  if (!f) return;
  await cancelSchoolEvent(ctx, f.id).catch((e) => { if (!(e instanceof UserError)) throw e; });
  revalidatePath("/events");
}

/** Records whether the person will come. */
export async function rsvpEvent(fd: FormData) {
  const ctx = await requirePerm("announce.view", "announce.send");
  const f = tryReadForm(fd, { id: formId, response: z.enum(["yes", "maybe", "no"]) });
  if (!f) return;
  await rsvpSchoolEvent(ctx, f.id, f.response).catch((e) => { if (!(e instanceof UserError)) throw e; });
  revalidatePath("/events");
}
