"use server";
import { requireCtx } from "@/lib/auth";
import { attempt } from "@/lib/action";
import { checkIn } from "@/lib/qr-attendance";
import type { FormState } from "@/components/action-form";

export async function checkInNow(code: string, fix: { lat: number; lng: number; accuracy: number } | null): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    const clean = fix && [fix.lat, fix.lng, fix.accuracy].every((n) => typeof n === "number" && Number.isFinite(n)) ? { lat: fix.lat, lng: fix.lng, accuracy: fix.accuracy } : null;
    return checkIn(ctx, String(code).slice(0, 120), clean);
  });
}
