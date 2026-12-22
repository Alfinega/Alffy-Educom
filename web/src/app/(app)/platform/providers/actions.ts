"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { attempt } from "@/lib/action";
import { Forbidden, refuseInSupportSession, requireCtx } from "@/lib/auth";
import { isSystemStaff } from "@/lib/chain-rules";
import { SCOPE_IDS, type ApiScope } from "@/lib/api-scopes";
import { addProvider, setProviderStatus } from "@/lib/integrations";
import type { FormState } from "@/components/action-form";
import { many, readField } from "@/lib/form";

async function staff() {
  const ctx = await requireCtx();
  refuseInSupportSession(ctx);
  if (!isSystemStaff(ctx.user.systemRole)) throw new Forbidden("Only EDUCOM System Admins and Masters can do this.");
  return ctx;
}

export async function approveProvider(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await staff();
    const p = await addProvider(ctx, {
      name: readField(fd, "name", z.string().trim().min(2, "Name the provider").max(80)),
      website: readField(fd, "website", z.url("Enter the website").max(200)),
      contactEmail: readField(fd, "contactEmail", z.email("Enter a contact email")),
      description: readField(fd, "description", z.string().trim().min(10, "Say what it does").max(500)),
      scopes: readField(fd, "scopes", many(z.enum(SCOPE_IDS as [ApiScope, ...ApiScope[]]), 20).refine((a) => a.length > 0, "Choose at least one kind of access")),
    });
    revalidatePath("/platform/providers");
    return `${p.name} is approved. Schools can now connect it.`;
  });
}

export async function providerStatus(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await staff();
    const status = readField(fd, "status", z.enum(["approved", "suspended"]));
    const reason = status === "suspended" ? readField(fd, "reason", z.string().trim().min(10, "Give a reason of at least 10 characters").max(500)) : null;
    const p = await setProviderStatus(ctx, readField(fd, "id", z.uuid()), status, reason);
    revalidatePath("/platform/providers");
    return status === "suspended" ? `${p.name} suspended. Its keys and webhooks stopped for every school.` : `${p.name} reinstated.`;
  });
}
