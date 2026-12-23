import type { Metadata } from "next";
import Link from "next/link";
import { desc, inArray, like } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { API_SCOPES, SCOPE_IDS, fromPermissions } from "@/lib/api-scopes";
import { ActionForm, FormFieldError, Submit } from "@/components/action-form";
import { RowAction } from "@/components/quick-form";
import { createKey, revokeKey } from "./actions";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Developer API") };
}

const when = (d: Date | null) => (d ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Kampala" }) : "—");

export default async function ApiKeys() {
  const { t } = await getT();
  const ctx = await requirePage("settings.manage");
  // metadata is JSON text written by Better Auth; narrow with LIKE, then check exactly.
  const rows = (await db.select().from(s.apiKeys).where(like(s.apiKeys.metadata, `%${ctx.school.id}%`)).orderBy(desc(s.apiKeys.createdAt)))
    .filter((k) => (JSON.parse(k.metadata ?? "{}") as { schoolId?: string }).schoolId === ctx.school.id);
  const owners = rows.length ? await db.select({ id: s.users.id, name: s.users.name }).from(s.users).where(inArray(s.users.id, rows.map((r) => r.referenceId))) : [];
  const now = new Date();
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="h1">{t("Developer API")}</h1>
          <p className="muted max-w-2xl">{t("Connect EDUCOM to your own systems: a gate scanner that marks attendance, an accounting package that reads fee payments, or a school website that shows announcements. A key works for this school only and can never do more than the person who made it.")}</p>
        </div>
        <div className="flex gap-2"><Link href="/docs/api" className="btn-secondary btn-sm">{t("API reference")}</Link><a href="/api/rpc/educom.proto" className="btn-secondary btn-sm">educom.proto</a></div>
      </div>

      <ActionForm action={createKey} resetOnSuccess className="card space-y-4">
        <h2 className="font-semibold">{t("New key")}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className="label" htmlFor="key-name">{t("Name")}</label><input id="key-name" name="name" className="input" placeholder={t("Gate scanner")} required /><FormFieldError name="name" /></div>
          <div><label className="label" htmlFor="key-exp">{t("Expires")}</label>
            <select id="key-exp" name="expires" className="input" defaultValue="365"><option value="30">{t("In 30 days")}</option><option value="90">{t("In 90 days")}</option><option value="365">{t("In a year")}</option><option value="never">{t("Never")}</option></select></div>
        </div>
        <fieldset>
          <legend className="label">{t("Scopes (what the key may do)")}</legend>
          <div className="grid gap-1 sm:grid-cols-2">
            {SCOPE_IDS.map((sc) => {
              const allowed = !API_SCOPES[sc].perms.length || API_SCOPES[sc].perms.some((p) => ctx.perms.has(p));
              return (
                <label key={sc} className={`flex items-start gap-2 rounded-lg px-2 py-1 text-sm ${allowed ? "" : "opacity-50"}`}>
                  <input type="checkbox" name="scopes" value={sc} disabled={!allowed} defaultChecked={sc === "school:read"} className="mt-1" />
                  <span><code className="font-mono text-xs">{sc}</code><span className="block text-xs text-stone-500">{API_SCOPES[sc].label}</span></span>
                </label>
              );
            })}
          </div>
          <FormFieldError name="scopes" />
        </fieldset>
        <Submit>{t("Create key")}</Submit>
      </ActionForm>

      <section className="card">
        <h2 className="mb-3 font-semibold">{t("Keys for")}{" "}{ctx.school.name}</h2>
        {rows.length === 0 ? <p className="muted">{t("No keys yet.")}</p> : (
          <table className="table">
            <thead><tr><th>{t("Name")}</th><th>{t("Key")}</th><th>{t("Scopes")}</th><th>{t("Made by")}</th><th>{t("Last used")}</th><th>{t("Expires")}</th><th></th></tr></thead>
            <tbody>{rows.map((k) => {
              const off = k.enabled === false, expired = !!k.expiresAt && k.expiresAt < now;
              const scopes = fromPermissions(k.permissions ? (JSON.parse(k.permissions) as Record<string, string[]>) : null);
              return (
                <tr key={k.id} className={off || expired ? "opacity-60" : ""}>
                  <td className="font-medium">{k.name}{off && <span className="badge ml-2">{t("Revoked")}</span>}{expired && !off && <span className="badge ml-2">{t("Expired")}</span>}</td>
                  <td className="font-mono text-xs">{k.start ?? k.prefix}…</td>
                  <td className="text-xs">{scopes.join(", ") || "none"}</td>
                  <td className="text-xs">{owners.find((o) => o.id === k.referenceId)?.name ?? "—"}</td>
                  <td className="text-xs">{when(k.lastRequest)}</td>
                  <td className="text-xs">{k.expiresAt ? when(k.expiresAt) : t("Never")}</td>
                  <td>{!off && <RowAction action={revokeKey} hidden={{ id: k.id }} label={t("Revoke")} />}</td>
                </tr>
              );
            })}</tbody>
          </table>
        )}
      </section>
    </div>
  );
}
