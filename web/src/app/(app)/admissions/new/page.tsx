import type { Metadata } from "next";
import { requirePage } from "@/lib/auth";
import { levelsOf } from "@/lib/queries";
import { ApplicationForm } from "./application-form";

export const metadata: Metadata = { title: "New application" };

export default async function NewApplication() {
  const ctx = await requirePage("admissions.manage");
  const levels = await levelsOf(ctx.school.id);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="h1">New application</h1>
        <p className="muted">Five parts: student, academic, guardian, documents and notes.</p>
      </div>
      <ApplicationForm levels={levels.map((l) => ({ id: l.id, name: l.name }))} />
    </div>
  );
}
