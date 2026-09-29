// Admissions pipeline board — applications grouped by status with moves.
import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { Hero, Panel } from "@/components/dashboard";
import { PipelineActions } from "./actions";
import { ApplyForm } from "./apply-form";

export const dynamic = "force-dynamic";

const COLUMNS = [
  "APPLIED",
  "UNDER_REVIEW",
  "DOCS_MISSING",
  "INTERVIEW_SET",
  "INTERVIEW_DONE",
  "PAYMENT_PENDING",
  "ENROLLED",
] as const;

export default async function AdmissionsPage() {
  const session = await requireSession([
    "system_master",
    "system_admin",
    "institution_admin",
    "hod",
  ]);
  const role = session.user.role as string;
  const privileged = role === "system_master" || role === "system_admin";
  const institutionId = (
    session.user as { institutionId?: string | null }
  ).institutionId;
  const where: Record<string, unknown> = {};
  if (!privileged) {
    if (!institutionId) {
      return (
        <Hero
          eyebrow="Admissions"
          title="No institution attached"
          body="Ask your administrator to attach your account to an institution."
        />
      );
    }
    where.institutionId = institutionId;
  }
  const items = await db.application.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 300,
  });
  const byStatus = new Map<string, typeof items>();
  for (const c of [...COLUMNS, "REJECTED", "WITHDRAWN"]) byStatus.set(c, []);
  for (const a of items) {
    const list = byStatus.get(a.status) ?? byStatus.get("APPLIED")!;
    list.push(a);
  }

  return (
    <>
      <Hero
        eyebrow="Admissions pipeline"
        title="Applications"
        body="Application → review → interview → decision → enrolment. Move cards forward; rejections and withdrawals are terminal and audited."
        badge={`${items.length} applications`}
      />
      <div className="grid gap-4 xl:grid-cols-4 lg:grid-cols-3 md:grid-cols-2">
        {COLUMNS.map((col) => (
          <Panel key={col} title={`${col.replaceAll("_", " ")} · ${(byStatus.get(col) ?? []).length}`}>
            <ul className="space-y-2">
              {(byStatus.get(col) ?? []).map((a) => (
                <li key={a.id} className="rounded-xl bg-white/[0.03] p-3 ring-1 ring-white/10">
                  <p className="truncate text-sm font-medium text-zinc-100">{a.studentName}</p>
                  <p className="mt-0.5 truncate text-xs text-zinc-500">
                    {a.email ?? a.phone ?? "no contact"}
                  </p>
                  <PipelineActions id={a.id} status={a.status} />
                </li>
              ))}
              {(byStatus.get(col) ?? []).length === 0 ? (
                <li className="text-xs text-zinc-600">Empty</li>
              ) : null}
            </ul>
          </Panel>
        ))}
      </div>
      <Panel title="Lodge an application">
        <p className="text-sm text-zinc-400">
          Registrars lodge here without leaving the board — the card enters at
          APPLIED.
        </p>
        <ApplyForm />
      </Panel>
    </>
  );
}
