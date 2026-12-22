import "server-only";
import { Code, ConnectError } from "@connectrpc/connect";
import type { FormState } from "@/components/action-form";

type Field = string | number | boolean | null | undefined | (string | number)[];

/**
 * Runs a screen's server action for the developer API, as the key's owner (the interceptor has set the context),
 * so the API gets exactly the screen's checks, rules and side effects. Fields go in as the form would send them:
 * true becomes "on" (a ticked box), false and missing values are left out (an unticked box), "" is sent as an
 * empty field (as a blank input would be), arrays repeat the field.
 */
export async function runAction(action: (s: FormState, fd: FormData) => Promise<FormState>, fields: Record<string, Field>): Promise<string> {
  return (await runActionFull(action, fields)).ok;
}

/** Like runAction, and also gives the page the action moved to, if any (some screens show what they made that way). */
export async function runActionFull(action: (s: FormState, fd: FormData) => Promise<FormState>, fields: Record<string, Field>): Promise<{ ok: string; redirect?: string }> {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    if (v === undefined || v === null || v === false) continue;
    if (Array.isArray(v)) for (const x of v) fd.append(k, String(x));
    else fd.append(k, v === true ? "on" : String(v));
  }
  let r: FormState;
  try {
    r = await action(null, fd);
  } catch (e) {
    // A screen action that ends by moving to another page did its work.
    if (e && typeof e === "object" && "digest" in e && String((e as { digest: string }).digest).startsWith("NEXT_REDIRECT")) {
      return { ok: "Done.", redirect: String((e as { digest: string }).digest).split(";")[2] };
    }
    throw e;
  }
  if (r?.error) {
    const fieldsBad = r.fields && Object.keys(r.fields).length;
    throw new ConnectError(r.error, fieldsBad ? Code.InvalidArgument : Code.FailedPrecondition, { "educom-error": fieldsBad ? "invalid_request" : "rejected" });
  }
  return { ok: r?.ok ?? "Done." };
}

/** Runs a form action that takes only FormData. */
export async function runFormAction(action: (fd: FormData) => Promise<unknown>, fields: Record<string, Field>) {
  return runAction(async (_s, fd) => { await action(fd); return { ok: "Done." }; }, fields);
}
