import type { Metadata } from "next";
import { desc, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { APPLICATION_TEMPLATE, STAFF_TEMPLATE, STUDENT_TEMPLATE } from "@/lib/importer";
import { ImportTool } from "./import-tool";
import { CONSENT_FIELDS, CONSENT_LABEL, type ConsentField } from "@/lib/consent-rules";
import { getT } from "@/lib/i18n";
import { getLoc } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Bulk import") };
}

export default async function Import() {
  const { t } = await getT();
  const loc = await getLoc();
  const ctx = await requirePage("import.run");
  const runs = await db.select({ r: s.importRuns, by: s.users.name }).from(s.importRuns).leftJoin(s.users, eq(s.users.id, s.importRuns.by))
    .where(eq(s.importRuns.schoolId, ctx.school.id)).orderBy(desc(s.importRuns.createdAt)).limit(10);
  return (
    <div className="space-y-6">
      <div><h1 className="h1">{t("Bulk import")}</h1><p className="muted">{t("Bring in a whole class list, staff list or batch of admissions applications at once, from Excel or CSV. Every row is checked first and you see the problems by line; nothing is saved until the whole file is clean.")}</p></div>
      <ImportTool templates={{ students: STUDENT_TEMPLATE, staff: STAFF_TEMPLATE, applications: APPLICATION_TEMPLATE }} kinds={ctx.perms.has("admissions.manage") ? ["students", "staff", "applications"] : ["students", "staff"]}
        consentLabels={Object.fromEntries(CONSENT_FIELDS.map((f) => [f, t(CONSENT_LABEL[f])])) as Record<ConsentField, string>} />
      {runs.length > 0 && (
        <section className="card text-sm"><h2 className="mb-2 font-semibold">{t("Recent imports")}</h2>
          {runs.map(({ r, by }) => <p key={r.id}>{r.createdAt.toLocaleString(loc, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" })} · {r.rows} {t(r.kind)} · {by}</p>)}</section>
      )}
    </div>
  );
}
