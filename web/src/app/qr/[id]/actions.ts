"use server";
import { revalidatePath } from "next/cache";
import { and, eq, gt } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { attempt } from "@/lib/action";
import { refuseInSupportSession, requireCtx } from "@/lib/auth";
import { UserError } from "@/lib/errors";
import { readField } from "@/lib/form";
import type { FormState } from "@/components/action-form";

/** The phone's answer to a QR code (C-EDU-053). A wrong number refuses the code, so a guess can't get through. */
export async function answerQr(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    refuseInSupportSession(ctx); // EDUCOM staff signed in as someone can never sign a computer in as them
    const id = readField(fd, "id", z.uuid());
    const pick = readField(fd, "pick", z.string().max(10));
    const row = await db.query.qrSignIns.findFirst({ where: and(eq(s.qrSignIns.id, id), eq(s.qrSignIns.status, "pending"), gt(s.qrSignIns.expiresAt, new Date())) });
    if (!row) throw new UserError("This QR code has expired or was already used. Show a new one on the computer.");
    const approve = pick !== "deny" && Number(pick) === row.number;
    const [done] = await db.update(s.qrSignIns).set({ status: approve ? "approved" : "denied", userId: approve ? ctx.user.id : null, decidedAt: new Date(), decidedSessionId: ctx.sessionId })
      .where(and(eq(s.qrSignIns.id, row.id), eq(s.qrSignIns.status, "pending"))).returning();
    if (!done) throw new UserError("This QR code was already answered.");
    await db.insert(s.auditLogs).values({ userId: ctx.user.id, schoolId: ctx.school.id, action: approve ? "auth.qr_approved" : "auth.qr_refused", entity: "user", entityId: ctx.user.id, meta: { qrId: row.id, device: row.device, ip: row.ip, wrongNumber: pick !== "deny" && !approve } });
    revalidatePath(`/qr/${id}`);
    if (approve) return "Approved. The computer is signing in now.";
    return pick === "deny" ? "Refused. Nobody was signed in." : "That wasn't the number on the computer, so the code was refused. Nobody was signed in.";
  });
}
