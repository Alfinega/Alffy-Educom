"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { attempt } from "@/lib/action";
import { UserError } from "@/lib/errors";
import { refuseInSupportSession, requirePerm } from "@/lib/auth";
import { SCOPE_IDS, type ApiScope } from "@/lib/api-scopes";
import { EVENT_IDS } from "@/lib/integrations-rules";
import { addEndpoint, connectProvider, deleteEndpoint, disconnectProvider, setEndpointEnabled, testEndpoint } from "@/lib/integrations";
import type { FormState } from "@/components/action-form";
import { flag, many, optionalId, readField } from "@/lib/form";

async function ctxOf() {
  const ctx = await requirePerm("settings.manage");
  refuseInSupportSession(ctx);
  return ctx;
}
const done = () => { revalidatePath("/integrations"); revalidatePath("/api-keys"); };
const scope = z.enum(SCOPE_IDS as [ApiScope, ...ApiScope[]]);

export async function connect(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await ctxOf();
    const r = await connectProvider(ctx, readField(fd, "providerId", z.uuid()), readField(fd, "scopes", many(scope, 20)));
    done();
    return `${r.provider.name} is connected. Give them this key through a safe channel; EDUCOM can't show it again:  ${r.key}`;
  });
}

export async function disconnect(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await ctxOf();
    await disconnectProvider(ctx, readField(fd, "linkId", z.uuid()));
    done();
    return "Disconnected. Its key stopped working and its webhooks were switched off.";
  });
}

export async function addHook(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await ctxOf();
    const r = await addEndpoint(ctx, {
      url: readField(fd, "url", z.string().trim().min(8, "Enter the address").max(500)),
      events: readField(fd, "events", many(z.enum(EVENT_IDS as [string, ...string[]]), 10)),
      providerId: readField(fd, "providerId", optionalId) ?? null,
    });
    done();
    return `Webhook added. Its signing secret, shown once: ${r.secret}  Check the EDUCOM-Signature header with it on every message.`;
  });
}

export async function hookAction(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await ctxOf();
    const id = readField(fd, "id", z.uuid());
    const op = readField(fd, "op", z.enum(["test", "on", "off", "delete"]));
    if (op === "test") {
      const r = await testEndpoint(ctx, id);
      done();
      return r.ok ? "Test delivered." : `Test failed: ${r.detail}`;
    }
    if (op === "delete") { if (!readField(fd, "sure", flag)) throw new UserError("Tick to confirm."); await deleteEndpoint(ctx, id); done(); return "Deleted."; }
    await setEndpointEnabled(ctx, id, op === "on");
    done();
    return op === "on" ? "Switched on. Failed messages from the last day will be sent again." : "Switched off.";
  });
}
