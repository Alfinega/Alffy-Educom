import type { Ctx } from "@/lib/auth";
import { API_SCOPES, SCOPE_IDS } from "@/lib/api-scopes";
import { MONEY_SCOPES } from "@/lib/mcp/tools";

/** The scopes this person may hand Claude: only what their own role allows, never more (same rule as API keys). Money scopes need settings.manage. */
export function grantableScopes(ctx: Ctx) {
  return SCOPE_IDS.filter((sc) => {
    const need = API_SCOPES[sc].perms;
    if (need.length && !need.some((p) => ctx.perms.has(p))) return false;
    if (!sc.endsWith(":read") && ctx.readOnly) return false;
    if (MONEY_SCOPES.has(sc) && !ctx.perms.has("settings.manage")) return false;
    return true;
  });
}
