"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { attempt } from "@/lib/action";
import { requirePerm } from "@/lib/auth";
import { formId, many, optionalId, readForm, text } from "@/lib/form";
import { addScreen, newScreenCode, revokeScreen, signOutDevice, updateScreen } from "@/lib/shared-screens";
import type { FormState } from "@/components/action-form";

const read = (fd: FormData) => {
  const v = readForm(fd, { name: text(200), streamId: optionalId, boards: many(z.string().max(20), 10), pollIds: many(formId, 40), until: text(10), maxDevices: z.coerce.number({ error: "Enter a number." }) });
  return { ...v, streamId: v.streamId ?? null };
};
export type ScreenForm = (FormState & { code?: string }) | null;

export async function addScreenAction(_: ScreenForm, fd: FormData): Promise<ScreenForm> {
  let code: string | undefined;
  const r = await attempt(async () => {
    code = (await addScreen(await requirePerm("settings.manage"), read(fd))).code;
    revalidatePath("/screens");
    return "Screen added.";
  });
  return { ...r, code };
}
export async function newCodeAction(_: ScreenForm, fd: FormData): Promise<ScreenForm> {
  let code: string | undefined;
  const r = await attempt(async () => {
    code = await newScreenCode(await requirePerm("settings.manage"), readForm(fd, { id: formId }).id);
    revalidatePath("/screens");
    return "New code made. The old one has stopped working.";
  });
  return { ...r, code };
}
export async function updateScreenAction(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    await updateScreen(await requirePerm("settings.manage"), readForm(fd, { id: formId }).id, read(fd));
    revalidatePath("/screens");
    return "Saved.";
  });
}
export async function revokeScreenAction(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    await revokeScreen(await requirePerm("settings.manage"), readForm(fd, { id: formId }).id);
    revalidatePath("/screens");
    return "Turned off. Every screen showing it has stopped.";
  });
}
export async function signOutDeviceAction(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const v = readForm(fd, { id: formId, deviceId: formId });
    await signOutDevice(await requirePerm("settings.manage"), v.id, v.deviceId);
    revalidatePath("/screens");
    return "Signed out.";
  });
}
