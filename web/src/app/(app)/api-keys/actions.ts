"use server";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { refuseInSupportSession, requirePerm } from "@/lib/auth";
import { auth } from "@/lib/better-auth";
import { API_SCOPES, SCOPE_IDS, toPermissions, type ApiScope } from "@/lib/api-scopes";
import { UserError } from "@/lib/errors";
import type { FormState } from "@/components/action-form";

const createSchema = z.object({
  name: z.string().trim().min(2, "Name the key after what uses it, e.g. 'Gate scanner'").max(60),
  scopes: z.array(z.enum(SCOPE_IDS as [ApiScope, ...ApiScope[]])).min(1, "Choose at least one scope"),
  expires: z.enum(["30", "90", "365", "never"]),
});

export async function createKey(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("settings.manage");
    refuseInSupportSession(ctx);
    const v = createSchema.parse({ name: fd.get("name"), scopes: fd.getAll("scopes"), expires: fd.get("expires") });
    // The owner must hold the permissions behind every scope they hand out.
    const missing = v.scopes.filter((sc) => API_SCOPES[sc].perms.length && !API_SCOPES[sc].perms.some((p) => ctx.perms.has(p)));
    if (missing.length) throw new UserError(`You can't give a key scopes you don't have yourself: ${missing.join(", ")}`);
    const res = await auth.api.createApiKey({
      body: {
        name: v.name, userId: ctx.user.id, permissions: toPermissions(v.scopes), metadata: { schoolId: ctx.school.id },
        expiresIn: v.expires === "never" ? null : Number(v.expires) * 86_400,
      },
    });
    await audit(ctx, "api_key.create", "api_key", res.id, { name: v.name, scopes: v.scopes, expires: v.expires });
    revalidatePath("/api-keys");
    return `Key created. Copy it now; EDUCOM only keeps a fingerprint and can't show it again:  ${res.key}`;
  });
}

export async function revokeKey(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("settings.manage");
    refuseInSupportSession(ctx);
    const id = z.string().min(1).parse(fd.get("id"));
    const key = await db.query.apiKeys.findFirst({ where: eq(s.apiKeys.id, id) });
    const meta = key?.metadata ? (JSON.parse(key.metadata) as { schoolId?: string }) : {};
    if (!key || meta.schoolId !== ctx.school.id) throw new UserError("Key not found.");
    await db.update(s.apiKeys).set({ enabled: false, updatedAt: new Date() }).where(and(eq(s.apiKeys.id, id)));
    await audit(ctx, "api_key.revoke", "api_key", id, { name: key.name });
    revalidatePath("/api-keys");
    return "Key revoked. Calls with it now get 401.";
  });
}
