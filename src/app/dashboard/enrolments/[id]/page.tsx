// Enrolment record — tabbed view (overview, guardians, consents, status).
import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { Hero, Panel } from "@/components/dashboard";
import { EnrolmentActions } from "./actions";

export const dynamic = "force-dynamic";

export default async function EnrolmentDetail({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireSession([
    "system_master",
    "system_admin",
    "institution_admin",
    "hod",
    "teacher",
    "student",
    "parent",
  ]);
  const { id } = await params;
  const role = session.user.role as string;
  const item = await db.enrolment.findUnique({
    where: { id },
    include: {
      class: true,
      academicYear: true,
      student: { select: { id: true, name: true, email: true } },
      guardianLinks: { include: { guardian: true } },
    },
  });
  if (!item) {
    return (
      <Hero eyebrow="Enrolments" title="Not found" body="This record does not exist." />
    );
  }
  const privileged = role === "system_master" || role === "system_admin";
  const institutionId = (session.user as { institutionId?: string | null }).institutionId;
  if (!privileged && item.institutionId !== institutionId) {
    return <Hero eyebrow="Enrolments" title="Forbidden" body="Different institution." />;
  }
  if (role === "student" && item.studentId !== session.user.id) {
    return <Hero eyebrow="Enrolments" title="Forbidden" body="This is not your record." />;
  }
  const isManager = ["system_master", "system_admin", "institution_admin", "hod"].includes(role);

  return (
    <>
      <Hero
        eyebrow={`Enrolment · ${item.studentIdNumber}`}
        title={item.student?.name ?? "Unlinked student"}
        body={`${item.status.replaceAll("_", " ")}${item.class ? ` · ${item.class.name}${item.class.section ? ` ${item.class.section}` : ""}` : ""}${item.academicYear ? ` · ${item.academicYear.name}` : ""}`}
      />
      <div className="grid gap-4 md:grid-cols-2">
        <Panel title="Overview">
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-zinc-500">Status</dt>
              <dd className="text-zinc-100">{item.status.replaceAll("_", " ")}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-zinc-500">Student</dt>
              <dd className="text-zinc-100">{item.student?.email ?? "—"}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-zinc-500">Admission</dt>
              <dd className="text-zinc-100">
                {item.admissionType ?? "—"}
                {item.admissionDate ? ` · ${new Date(item.admissionDate).toLocaleDateString()}` : ""}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-zinc-500">Previous school</dt>
              <dd className="text-zinc-100">{item.previousSchool ?? "—"}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-zinc-500">Opened</dt>
              <dd className="text-zinc-100">{new Date(item.createdAt).toLocaleString()}</dd>
            </div>
          </dl>
        </Panel>
        <Panel title="Guardians">
          {item.guardianLinks.length === 0 ? (
            <p className="text-sm text-zinc-400">No guardians linked yet.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {item.guardianLinks.map((l) => (
                <li key={l.guardianId} className="flex justify-between gap-3">
                  <span className="text-zinc-100">
                    {l.guardian.name}{" "}
                    <span className="text-zinc-500">· {l.guardian.relationship}</span>
                  </span>
                  {l.guardian.isPrimaryFeePayer ? (
                    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-300">
                      Fee payer
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      <Panel title="Consents">
        <ul className="grid gap-2 text-sm sm:grid-cols-3">
          {(
            [
              ["Enrolment", item.consentEnrolment],
              ["Privacy", item.consentPrivacy],
              ["Media", item.consentMedia],
            ] as const
          ).map(([label, ok]) => (
            <li
              key={label}
              className={`rounded-xl px-3 py-2 ring-1 ${ok ? "bg-emerald-500/10 text-emerald-300 ring-emerald-500/30" : "bg-white/5 text-zinc-400 ring-white/10"}`}
            >
              {label}: {ok ? "given" : "missing"}
            </li>
          ))}
        </ul>
      </Panel>
      <EnrolmentActions
        id={item.id}
        status={item.status}
        consents={{
          consentEnrolment: item.consentEnrolment,
          consentPrivacy: item.consentPrivacy,
          consentMedia: item.consentMedia,
        }}
        isManager={isManager}
      />
    </>
  );
}
