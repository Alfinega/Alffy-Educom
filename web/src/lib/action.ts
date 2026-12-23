import { ZodError } from "zod";
import { Forbidden } from "./auth";
import { fieldErrors } from "./validation";
import { UserError } from "./errors";
import type { FormState } from "@/components/action-form";
import { getT } from "./i18n";
import { tMessage } from "./i18n-dict";

/** Wraps a server action body so validation, permission and business errors come back as form state. */
export async function attempt(fn: () => Promise<string | void>): Promise<FormState> {
  const r = await attemptRaw(fn);
  if (!r) return r;
  // Messages are written in English; those with a translation are shown in the person's language (C-EDU-096).
  const { t } = await getT().catch(() => ({ t: (x: string) => x }));
  return { ...r, ...(r.ok ? { ok: tMessage(t, r.ok) } : {}), ...(r.error ? { error: tMessage(t, r.error) } : {}) };
}

async function attemptRaw(fn: () => Promise<string | void>): Promise<FormState> {
  try {
    const ok = await fn();
    return { ok: ok ?? "Saved." };
  } catch (e) {
    if (e instanceof ZodError) {
      const fields = fieldErrors(e);
      return { error: Object.values(fields)[0] ?? "Please check the form.", fields };
    }
    if (e instanceof Forbidden) return { error: e.message };
    if (e && typeof e === "object" && "digest" in e && String((e as { digest: string }).digest).startsWith("NEXT_")) throw e;
    if (e instanceof UserError) return { error: e.message };
    console.error(e);
    return { error: "Something went wrong. It has been logged." };
  }
}
