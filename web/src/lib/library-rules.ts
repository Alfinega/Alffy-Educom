/** Seller libraries (C-EDU-077). Pure rules; no database. */
export const LIB_DAYS = 30;
export const LIB_MIN = 500;
export const LIB_MAX = 500_000;
export const SEAT_MIN = 100;

export type Scope = "person" | "department" | "school";
export const SCOPE_LABEL: Record<Scope, string> = { person: "Just me", department: "My department", school: "The whole school" };

export function planRefusal(monthly: number, seat: number | null): string | null {
  if (!Number.isInteger(monthly) || monthly < LIB_MIN || monthly > LIB_MAX) return `Set a monthly price of UGX ${LIB_MIN.toLocaleString("en-GB")} to ${LIB_MAX.toLocaleString("en-GB")}.`;
  if (seat != null && (!Number.isInteger(seat) || seat < SEAT_MIN || seat > monthly)) return `A price per person for groups must be UGX ${SEAT_MIN} up to the monthly price.`;
  return null;
}

/** What a subscription costs: one person pays the monthly price; a group pays the per-person price for each member covered. */
export function priceFor(scope: Scope, plan: { monthlyPrice: number; seatPrice: number | null }, seats: number): number | null {
  if (scope === "person") return plan.monthlyPrice;
  if (plan.seatPrice == null || seats < 1) return null;
  return plan.seatPrice * seats;
}

/** Who may pay for which scope. */
export function scopeRefusal(o: { scope: Scope; age: number | null; isHod: boolean; department: string | null; isAdmin: boolean; seatPrice: number | null; self: boolean }): string | null {
  if (o.self) return "You can't subscribe to your own library.";
  if (o.age != null && o.age < 18) return "Students under 18 buy items one at a time instead.";
  if (o.scope === "department" && (!o.isHod || !o.department)) return "Only a head of department can subscribe for their department.";
  if (o.scope === "school" && !o.isAdmin) return "Only the school's administrator can subscribe for the whole school.";
  if (o.scope !== "person" && o.seatPrice == null) return "This seller only offers subscriptions for one person.";
  return null;
}

/** A new month starts now, or straight after the current one if it's still running. */
export function nextPeriod(currentEnd: Date | null, now = new Date()): { startsAt: Date; endsAt: Date } {
  const startsAt = currentEnd && currentEnd > now ? currentEnd : now;
  return { startsAt, endsAt: new Date(startsAt.getTime() + LIB_DAYS * 86400_000) };
}

/** Whether a subscription covers this person. */
export function covers(sub: { scope: string; payerId: string; department: string | null; startsAt: Date; endsAt: Date }, viewer: { id: string; departments: string[]; inSchool: boolean }, now = new Date()): boolean {
  if (now < sub.startsAt || now >= sub.endsAt) return false;
  if (sub.scope === "person") return sub.payerId === viewer.id;
  if (sub.scope === "department") return !!sub.department && viewer.departments.includes(sub.department);
  if (sub.scope === "school") return viewer.inSchool;
  return false;
}
