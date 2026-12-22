/* Parent consent (Uganda Data Protection and Privacy Act 2019): what a parent or guardian can change themselves,
   and what goes to the school as a request. Pure rules, unit-tested without a database. */

export type ConsentField = "enrolment" | "dataPrivacy" | "media" | "crossBorderStorage";

export const CONSENT_LABEL: Record<ConsentField, string> = {
  enrolment: "Enrolment at the school",
  dataPrivacy: "The school keeping and using your child's records",
  media: "Photos and videos of your child in school publications",
  crossBorderStorage: "Records stored on servers outside Uganda",
};

export const CONSENT_HELP: Record<ConsentField, string> = {
  enrolment: "To end enrolment, contact the school office.",
  dataPrivacy: "Withdrawing this sends a request to the school, which must answer it. The school may need some records by law.",
  media: "You can give or withdraw this at any time. Staff see your choice on your child's record.",
  crossBorderStorage: "EDUCOM's database is hosted outside Uganda. Withdrawing this sends a request to the school's data protection officer, who must tell you what can be done.",
};

/**
 * What happens when a parent changes a consent. "set" changes it straight away; "request" keeps the consent as it is
 * and files a request with the school; "office" can't be done from the portal.
 */
export function consentChange(field: ConsentField, value: boolean): "set" | "request" | "office" {
  if (field === "enrolment") return "office";
  if (field === "media") return "set";
  // Giving consent back is always allowed straight away; withdrawing it goes to the school.
  return value ? "set" : "request";
}

/** Whether staff should see a warning on the student's record. */
export function consentFlags(c: Partial<Record<ConsentField, boolean>> | null | undefined): string[] {
  if (!c) return ["No consent recorded"];
  const out: string[] = [];
  if (c.media === false) out.push("No photos or videos");
  if (c.dataPrivacy === false) out.push("Records consent withdrawn");
  if (c.crossBorderStorage === false) out.push("Cross-border storage not agreed");
  return out;
}

/* Under-13s (C-EDU-034, spec 12.3): a learner under 13 gets an EDUCOM sign-in only with a parent's data protection consent
   on record, and can't sign in while it is withdrawn. Age is counted on Kampala's date. */
export function ageOn(dateOfBirth: string, today: string): number {
  const [by, bm, bd] = dateOfBirth.slice(0, 10).split("-").map(Number);
  const [ty, tm, td] = today.slice(0, 10).split("-").map(Number);
  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0);
}

export function under13Problem(dateOfBirth: string | null | undefined, consents: { dataPrivacy?: boolean } | null | undefined, today: string): string | null {
  if (!dateOfBirth) return null;
  if (ageOn(dateOfBirth, today) >= 13) return null;
  if (consents?.dataPrivacy) return null;
  return "This learner is under 13, so they can have an EDUCOM sign-in only with a parent's data protection consent on record.";
}
