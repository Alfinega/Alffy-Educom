"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { attempt } from "@/lib/action";
import { requireCtx } from "@/lib/auth";
import type { FormState } from "@/components/action-form";
import { addDevice, newDeviceToken, removeDevice, updateDevice } from "@/lib/attendance-devices";

const read = (fd: FormData) => z.object({ name: z.string().max(200), location: z.string().max(200).default(""), audience: z.string().max(20), lateAfter: z.string().max(10) })
  .parse({ name: fd.get("name") ?? "", location: fd.get("location") ?? "", audience: fd.get("audience") ?? "both", lateAfter: fd.get("lateAfter") ?? "08:00" });

export async function addDeviceAction(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    const r = await addDevice(ctx, read(fd));
    revalidatePath("/attendance/devices");
    return `Device added. Put this token into the device or its connector now; it won't be shown again: ${r.token}`;
  });
}
export async function updateDeviceAction(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    await updateDevice(ctx, z.uuid().parse(fd.get("id")), { ...read(fd), active: fd.get("active") === "on" });
    revalidatePath("/attendance/devices");
    return "Saved.";
  });
}
export async function newTokenAction(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    const token = await newDeviceToken(ctx, z.uuid().parse(fd.get("id")));
    revalidatePath("/attendance/devices");
    return `New token (the old one stops working now; shown once): ${token}`;
  });
}
export async function removeDeviceAction(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    await removeDevice(ctx, z.uuid().parse(fd.get("id")));
    revalidatePath("/attendance/devices");
    return "Removed.";
  });
}
