/* Student biodata (C-EDU-052): every field a Ugandan secondary school keeps about a learner beyond the basics,
   in one list that the edit form, the profile view, the completeness bar and the Excel template all read.
   Where each field is kept:
   - profile: plain, seen by anyone who can see the student (class teachers of their class and up);
   - private: sealed (AES-256-GCM), seen only with "students.private" (head and admins);
   - health: sealed (the existing medical record), seen with "students.health" (admins, the sick bay) or "students.private";
   - history: plain, the student's results before this school. */

export type Store = "profile" | "private" | "health" | "history";
export type FieldKind = "text" | "long" | "select" | "number" | "year";
export type BioField = { key: string; label: string; store: Store; kind?: FieldKind; options?: readonly string[]; hint?: string; max?: number };
export type BioSection = { id: string; title: string; note?: string; fields: BioField[] };

const YES_NO = ["No", "Yes"] as const;
const ALIVE = ["Alive", "Deceased", "Not known"] as const;
const person = (who: "father" | "mother", label: string): BioField[] => [
  { key: `${who}Name`, label: `${label}'s name`, store: "private" },
  { key: `${who}Status`, label: `${label} alive?`, store: "private", kind: "select", options: ALIVE },
  { key: `${who}Phone`, label: `${label}'s phone`, store: "private" },
  { key: `${who}Occupation`, label: `${label}'s occupation`, store: "private" },
  { key: `${who}Employer`, label: `${label}'s employer`, store: "private" },
  { key: `${who}Nin`, label: `${label}'s NIN`, store: "private" },
];

export const BIO_SECTIONS: BioSection[] = [
  { id: "identity", title: "Birth and identity", fields: [
    { key: "placeOfBirth", label: "Place of birth", store: "profile" },
    { key: "birthCertNo", label: "Birth certificate number", store: "private" },
    { key: "religion", label: "Religion", store: "private", kind: "select", options: ["Catholic", "Anglican", "Muslim", "Pentecostal / Born again", "Seventh-day Adventist", "Orthodox", "Other Christian", "Other", "None", "Prefer not to say"] },
    { key: "languages", label: "Languages spoken", store: "profile", hint: "e.g. English, Luganda" },
    { key: "refugeeStatus", label: "Refugee or asylum seeker?", store: "private", kind: "select", options: YES_NO },
  ] },
  { id: "home", title: "Home", fields: [
    { key: "district", label: "Home district", store: "profile" },
    { key: "subcounty", label: "Sub-county / division", store: "private" },
    { key: "parish", label: "Parish", store: "private" },
    { key: "village", label: "Village / zone (LC1)", store: "private" },
    { key: "homeAddress", label: "Home address or directions", store: "private", kind: "long" },
    { key: "livesWith", label: "Lives with", store: "private", kind: "select", options: ["Both parents", "Mother", "Father", "Guardian", "Relative", "Sponsor / home", "Other"] },
    { key: "distanceKm", label: "Distance from school (km)", store: "profile", kind: "number" },
    { key: "travelMode", label: "How they get to school", store: "profile", kind: "select", options: ["Walks", "Boda boda", "Taxi / bus", "School bus", "Private car", "Bicycle", "Boards at school"] },
  ] },
  { id: "family", title: "Family, sponsor and emergency contacts", note: "Parents' portal accounts and fee payers stay under Family; this is the fuller record.", fields: [
    ...person("father", "Father"),
    ...person("mother", "Mother"),
    { key: "orphanStatus", label: "Orphan status", store: "private", kind: "select", options: ["Not an orphan", "Lost father", "Lost mother", "Lost both parents"] },
    { key: "sponsorName", label: "Sponsor (if not the parents)", store: "private" },
    { key: "sponsorPhone", label: "Sponsor's phone", store: "private" },
    { key: "emergency1Name", label: "Emergency contact 1", store: "private" },
    { key: "emergency1Relationship", label: "Relationship", store: "private" },
    { key: "emergency1Phone", label: "Phone", store: "private" },
    { key: "emergency2Name", label: "Emergency contact 2", store: "private" },
    { key: "emergency2Relationship", label: "Relationship", store: "private" },
    { key: "emergency2Phone", label: "Phone", store: "private" },
  ] },
  { id: "health", title: "Health", fields: [
    { key: "bloodGroup", label: "Blood group", store: "health", kind: "select", options: ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-", "Not known"] },
    { key: "allergies", label: "Allergies", store: "health" },
    { key: "conditions", label: "Long-term conditions", store: "health", hint: "e.g. asthma, sickle cell, epilepsy" },
    { key: "medicines", label: "Regular medicines", store: "health" },
    { key: "immunisations", label: "Immunisations", store: "health", hint: "e.g. HPV, tetanus, COVID-19" },
    { key: "disability", label: "Disability", store: "health" },
    { key: "specialNeeds", label: "Special learning needs", store: "health" },
    { key: "clinic", label: "Usual clinic or hospital", store: "health" },
    { key: "doctorContact", label: "Doctor's name and phone", store: "health" },
  ] },
  { id: "history", title: "Entry and past results", fields: [
    { key: "lastClass", label: "Class at previous school", store: "history" },
    { key: "lastAverage", label: "Last average at previous school", store: "history" },
    { key: "pleIndex", label: "PLE index number", store: "history" },
    { key: "pleYear", label: "PLE year", store: "history", kind: "year" },
    { key: "pleAggregate", label: "PLE aggregate", store: "history", kind: "number", hint: "4 to 36" },
    { key: "pleDivision", label: "PLE division", store: "history", kind: "select", options: ["Division 1", "Division 2", "Division 3", "Division 4", "U", "X"] },
    { key: "uceIndex", label: "UCE index number", store: "history" },
    { key: "uceYear", label: "UCE year", store: "history", kind: "year" },
    { key: "uceResult", label: "UCE result", store: "history", hint: "division or result level" },
    { key: "combination", label: "A-level subject combination", store: "history", hint: "e.g. PCM/ICT" },
  ] },
  { id: "interests", title: "Clubs, sports and talents", fields: [
    { key: "clubs", label: "Clubs", store: "profile" },
    { key: "sports", label: "Sports", store: "profile" },
    { key: "talents", label: "Talents", store: "profile" },
  ] },
];

export const BIO_FIELDS = BIO_SECTIONS.flatMap((x) => x.fields);
export const FIELD_MAX = 200;
export const LONG_MAX = 1000;

/** Who may see or change a store. */
export type BioAccess = { private: boolean; health: boolean };
export const canSee = (store: Store, a: BioAccess) => store === "private" ? a.private : store === "health" ? a.health || a.private : true;

/** Cleans one field's value: trimmed, within its length, in its list, a sensible number or year. Empty means "not recorded". */
export function cleanValue(f: BioField, raw: unknown, thisYear = new Date().getFullYear()): string | { error: string } {
  const v = String(raw ?? "").replace(/\s+/g, " ").trim();
  if (!v) return "";
  const max = f.kind === "long" ? LONG_MAX : f.max ?? FIELD_MAX;
  if (v.length > max) return { error: `${f.label}: keep it under ${max} characters` };
  if (f.kind === "select" && f.options && !f.options.includes(v)) return { error: `${f.label}: choose from the list` };
  if (f.kind === "number" && !/^\d+(\.\d+)?$/.test(v)) return { error: `${f.label}: enter a number` };
  if (f.key === "pleAggregate" && (Number(v) < 4 || Number(v) > 36)) return { error: "PLE aggregate: it is between 4 and 36" };
  if (f.kind === "year" && (!/^\d{4}$/.test(v) || Number(v) < 1950 || Number(v) > thisYear)) return { error: `${f.label}: enter a year like ${thisYear - 1}` };
  return v;
}

/** Applies a form's values to the stores the editor may change. Stores they can't see are left exactly as they were. */
export function applyBio(current: Record<Store, Record<string, string>>, input: Record<string, unknown>, a: BioAccess, thisYear?: number) {
  const next: Record<Store, Record<string, string>> = { profile: { ...current.profile }, private: { ...current.private }, health: { ...current.health }, history: { ...current.history } };
  const changed: string[] = [];
  const errors: string[] = [];
  for (const f of BIO_FIELDS) {
    if (!canSee(f.store, a) || !(f.key in input)) continue;
    const before0 = current[f.store][f.key] ?? "";
    if (String(input[f.key] ?? "").replace(/\s+/g, " ").trim() === before0) continue; // unchanged, even if saved before these rules
    const v = cleanValue(f, input[f.key], thisYear);
    if (typeof v !== "string") { errors.push(v.error); continue; }
    const before = current[f.store][f.key] ?? "";
    if (v === before) continue;
    if (v) next[f.store][f.key] = v; else delete next[f.store][f.key];
    changed.push(f.key);
  }
  return { next, changed, errors };
}

/** How complete the record is, counting only the fields this person can see. */
export function completeness(stores: Record<Store, Record<string, string>>, a: BioAccess) {
  const fields = BIO_FIELDS.filter((f) => canSee(f.store, a));
  const filled = fields.filter((f) => (stores[f.store][f.key] ?? "").trim()).length;
  return { filled, total: fields.length, pct: fields.length ? Math.round((filled / fields.length) * 100) : 100 };
}
