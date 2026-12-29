import type { Metadata } from "next";
import { and, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { streamsOf, streamLabel } from "@/lib/queries";
import { EnrolmentWizard, type WizardData } from "./wizard";
import { fill } from "@/lib/i18n-dict";
import { consentForm } from "@/lib/consents";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Enrol a student") };
}

export default async function NewStudent({ searchParams }: PageProps<"/students/new">) {
  const { t } = await getT();
  const ctx = await requirePage("students.manage", "admissions.manage");
  const { application } = await searchParams;
  const streams = await streamsOf(ctx.school.id);
  const app = typeof application === "string"
    ? await db.query.applications.findFirst({ where: and(eq(s.applications.id, application), eq(s.applications.schoolId, ctx.school.id)) })
    : undefined;

  const today = new Date().toISOString().slice(0, 10);
  const d = app?.data;
  const initial: WizardData = {
    applicationId: app?.id,
    basic: {
      firstName: d?.student?.firstName ?? "", lastName: d?.student?.lastName ?? "", otherNames: "",
      gender: (d?.student?.gender as "female" | "male") ?? "female", dateOfBirth: d?.student?.dateOfBirth ?? "",
      nationality: d?.student?.nationality ?? "Ugandan", nationalId: "", phone: "",
    },
    admission: {
      admittedOn: today, streamId: streams.find((x) => x.levelId === app?.levelId)?.id ?? "", house: "",
      studentType: "day", previousSchool: d?.academic?.previousSchool ?? "", transferReason: "",
    },
    guardians: [{
      name: d?.guardian?.name ?? "", relationship: d?.guardian?.relationship ?? "", occupation: "",
      phone: d?.guardian?.phone ?? "", email: d?.guardian?.email ?? "", isPrimaryFeePayer: true,
    }],
    health: { bloodGroup: "", allergies: "", conditions: "", doctorContact: "", lastClass: "", lastAverage: d?.academic?.lastResults ?? "" },
    logistics: { transport: "none", feePlan: "standard", scholarshipPct: 0, paymentFrequency: "termly" },
    consent: { enrolment: null, dataPrivacy: null, media: null, crossBorderStorage: null, healthDetails: null, chatClasses: null, givenBy: "" },
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="h1">{t("Enrol a student")}</h1>
        <p className="muted">{app ? fill(t("From application %s."), app.ref) : t("Six steps. Student and admission numbers are generated when you finish.")}</p>
      </div>
      <EnrolmentWizard
        initial={initial}
        consent={consentForm(t, ctx.school)}
        streams={streams.map((x) => ({ id: x.id, label: streamLabel(x) }))}
        houses={ctx.school.settings.houses}
      />
    </div>
  );
}
