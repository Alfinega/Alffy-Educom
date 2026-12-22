"use server";
import { redirect } from "next/navigation";
import { Forbidden, requirePerm } from "@/lib/auth";
import { attempt } from "@/lib/action";
import { UserError } from "@/lib/errors";
import { closeSession, openSession, sessionFrame } from "@/lib/qr-attendance";
import { RADIUS } from "@/lib/qr-attendance-rules";
import type { FormState } from "@/components/action-form";

const int = (v: FormDataEntryValue | null, d: number) => (v === null || v === "" ? d : Number(v));
const num = (v: FormDataEntryValue | null) => (v === null || v === "" ? null : Number(v));

export async function startQr(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("attendance.mark");
    const streamId = String(fd.get("streamId") ?? "");
    if (!/^[0-9a-f-]{36}$/.test(streamId)) throw new UserError("Choose a class.");
    const check = fd.get("locationCheck") === "on";
    const id = await openSession(ctx, {
      streamId, minutes: int(fd.get("minutes"), 15), lateAfter: int(fd.get("lateAfter"), 10),
      radiusM: check ? int(fd.get("radiusM"), RADIUS.default) : null,
      lat: check ? num(fd.get("lat")) : null, lng: check ? num(fd.get("lng")) : null,
    });
    redirect(`/attendance/qr?id=${id}`);
  });
}

export type Frame = Awaited<ReturnType<typeof sessionFrame>>;

export async function qrFrame(id: string): Promise<{ ok: true; frame: Frame } | { ok: false; error: string }> {
  try {
    const ctx = await requirePerm("attendance.mark");
    return { ok: true, frame: await sessionFrame(ctx, id) };
  } catch (e) {
    if (e && typeof e === "object" && "digest" in e && String((e as { digest: string }).digest).startsWith("NEXT_")) throw e;
    if (e instanceof UserError || e instanceof Forbidden) return { ok: false, error: e.message };
    console.error(e);
    return { ok: false, error: "The register couldn't be loaded." };
  }
}

export async function closeQr(id: string, markRestAbsent: boolean): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("attendance.mark");
    return closeSession(ctx, id, markRestAbsent);
  });
}
