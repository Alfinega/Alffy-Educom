/* Multi-campus rules (decision D-010). Pure functions, so they are unit-tested without a database. */

export type CampusMember = { role: string; campusId: string | null };

/**
 * The campuses a person is limited to in their school, or null for every campus.
 * EDUCOM staff and anyone holding a school-wide staff role see every campus. Students and parents are
 * scoped by their own classes and children instead, so they get null here too.
 */
export function campusLimit(memberships: CampusMember[], systemRole: string | null): string[] | null {
  if (systemRole === "system_master" || systemRole === "system_admin") return null;
  const staffLike = memberships.filter((m) => m.role !== "student" && m.role !== "parent");
  if (!staffLike.length) return null;
  if (staffLike.some((m) => !m.campusId)) return null;
  return [...new Set(staffLike.map((m) => m.campusId as string))];
}

/** A class with no campus is shared by every campus. */
export function inCampus(campusId: string | null, limit: string[] | null): boolean {
  return limit === null || campusId === null || limit.includes(campusId);
}

/** Short campus code: capitals, digits and dashes, 2 to 12 characters. Derived from the name when left blank. */
export function campusCode(name: string, code?: string | null): string {
  const raw = (code && code.trim()) || name.split(/\s+/).filter(Boolean).map((w) => w[0]).join("") || name;
  return raw.toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 12).padEnd(2, "X");
}

/** Which campus's fee items apply to a student: items for every campus plus the student's own campus. */
export function feeItemApplies(item: { campusId: string | null }, studentCampusId: string | null): boolean {
  return item.campusId === null || item.campusId === studentCampusId;
}

/**
 * The campus a person may file a new record under. Blank means every campus, which only someone without a campus
 * limit may choose; a person limited to one campus gets that campus. Returns an error message when the choice is out of reach.
 */
export function pickCampus(chosen: string | null, limit: string[] | null): { campusId: string | null } | { error: string } {
  if (limit === null) return { campusId: chosen };
  if (chosen) return limit.includes(chosen) ? { campusId: chosen } : { error: "You can only add records for your own campus." };
  return limit.length === 1 ? { campusId: limit[0] } : { error: "Choose one of your campuses." };
}
