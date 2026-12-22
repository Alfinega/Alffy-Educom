/* Parent change requests and permission slips (C-EDU-038): pure rules, tested without a database. */
import type { ProfileChanges } from "@/db/schema";

export type ChangeForm = {
  guardianName?: string; guardianPhone?: string; guardianEmail?: string; guardianOccupation?: string;
  studentPhone?: string; bloodGroup?: string; allergies?: string; conditions?: string; doctorContact?: string;
};
type Current = {
  guardian: { name: string; phone: string; email: string | null; occupation: string | null };
  studentPhone: string | null;
  health: Record<string, string>; // opened
};

const HEALTH_KEYS = ["bloodGroup", "allergies", "conditions", "doctorContact"] as const;

export const CHANGE_LABEL: Record<string, string> = {
  "guardian.name": "Your name", "guardian.phone": "Your phone", "guardian.email": "Your email", "guardian.occupation": "Your occupation",
  "student.phone": "Child's phone", "health.bloodGroup": "Blood group", "health.allergies": "Allergies", "health.conditions": "Medical conditions", "health.doctorContact": "Doctor's contact",
};

/** Only the fields the parent filled in that differ from what the school has. Health values are returned open; seal before saving. */
export function proposedChanges(form: ChangeForm, cur: Current): ProfileChanges {
  const out: ProfileChanges = {};
  const g: NonNullable<ProfileChanges["guardian"]> = {};
  if (form.guardianName && form.guardianName !== cur.guardian.name) g.name = form.guardianName;
  if (form.guardianPhone && form.guardianPhone !== cur.guardian.phone) g.phone = form.guardianPhone;
  if (form.guardianEmail && form.guardianEmail !== (cur.guardian.email ?? "").toLowerCase()) g.email = form.guardianEmail;
  if (form.guardianOccupation && form.guardianOccupation !== (cur.guardian.occupation ?? "")) g.occupation = form.guardianOccupation;
  if (Object.keys(g).length) out.guardian = g;
  if (form.studentPhone && form.studentPhone !== (cur.studentPhone ?? "")) out.student = { phone: form.studentPhone };
  const h: Record<string, string> = {};
  for (const k of HEALTH_KEYS) { const v = form[k]; if (v && v !== (cur.health[k] ?? "")) h[k] = v; }
  if (Object.keys(h).length) out.health = h;
  return out;
}

export const hasChanges = (c: ProfileChanges) => Boolean(c.guardian || c.student || (c.health && Object.keys(c.health).length));

/** Label and new value for each change, for the parent and the office. Pass health already opened. */
export function describeChanges(c: ProfileChanges, openedHealth: Record<string, string> = {}) {
  const rows: { label: string; value: string }[] = [];
  for (const [k, v] of Object.entries(c.guardian ?? {})) rows.push({ label: CHANGE_LABEL[`guardian.${k}`] ?? k, value: String(v) });
  for (const [k, v] of Object.entries(c.student ?? {})) rows.push({ label: CHANGE_LABEL[`student.${k}`] ?? k, value: String(v) });
  for (const [k, v] of Object.entries(openedHealth)) rows.push({ label: CHANGE_LABEL[`health.${k}`] ?? k, value: v });
  return rows;
}

/** A slip takes answers until the end of its due day (Kampala) unless staff closed it. */
export const slipOpen = (slip: { dueOn: string; closedAt: Date | null }, todayKampala: string) => !slip.closedAt && todayKampala <= slip.dueOn;

export function slipTally(answers: { answer: "yes" | "no" }[], learners: number) {
  const yes = answers.filter((a) => a.answer === "yes").length;
  const no = answers.filter((a) => a.answer === "no").length;
  return { yes, no, waiting: Math.max(0, learners - yes - no) };
}
