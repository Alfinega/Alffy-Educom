"use server";
import { revalidatePath } from "next/cache";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { Forbidden, refuseInSupportSession, requireCtx } from "@/lib/auth";
import { attempt } from "@/lib/action";
import { isSystemStaff } from "@/lib/chain-rules";
import { UserError } from "@/lib/errors";
import { readField } from "@/lib/form";
import { cleanCidr, clientIp, ipInCidr } from "@/lib/login-defence-rules";
import { headers } from "next/headers";
import type { FormState } from "@/components/action-form";

async function staff() {
  const ctx = await requireCtx();
  refuseInSupportSession(ctx);
  if (!isSystemStaff(ctx.user.systemRole)) throw new Forbidden("Only EDUCOM System Admins and Masters can do this.");
  return ctx;
}

/** Blocks sign-in from a network range (C-EDU-054). */
export async function addIpBlock(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await staff();
    const cidr = cleanCidr(readField(fd, "cidr", z.string().trim().min(1, "Enter an address or range").max(60)));
    if (!cidr) throw new UserError("Enter an address like 41.210.5.9, or a range like 41.210.0.0/16 (no wider than /8, or /16 for IPv6).");
    const reason = readField(fd, "reason", z.string().trim().min(5, "Give a reason of at least 5 characters").max(300));
    const hours = readField(fd, "hours", z.coerce.number().int().min(0).max(24 * 365));
    // Don't let anyone lock themselves out by accident.
    const mine = clientIp((await headers()).get("x-forwarded-for"));
    if (mine && ipInCidr(mine, cidr)) throw new UserError(`That range includes your own address (${mine}), so it would block you too.`);
    await db.insert(s.ipBlocks).values({ cidr, reason, auto: false, expiresAt: hours ? new Date(Date.now() + hours * 3_600_000) : null, createdBy: ctx.user.id });
    await db.insert(s.auditLogs).values({ userId: ctx.user.id, action: "security.ip_blocked", entity: "ip", meta: { cidr, reason, hours } });
    revalidatePath("/platform/security");
    return `Blocked ${cidr}${hours ? ` for ${hours} hour${hours === 1 ? "" : "s"}` : " until lifted"}.`;
  });
}

export async function liftIpBlock(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await staff();
    const id = readField(fd, "id", z.uuid());
    const [b] = await db.update(s.ipBlocks).set({ liftedAt: new Date(), liftedBy: ctx.user.id }).where(and(eq(s.ipBlocks.id, id), isNull(s.ipBlocks.liftedAt))).returning();
    if (!b) throw new UserError("That block was already lifted.");
    await db.insert(s.auditLogs).values({ userId: ctx.user.id, action: "security.ip_unblocked", entity: "ip", meta: { cidr: b.cidr } });
    revalidatePath("/platform/security");
    return `Lifted the block on ${b.cidr}.`;
  });
}
