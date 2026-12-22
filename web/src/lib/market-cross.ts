/** Selling across EDUCOM schools (C-EDU-076). Pure rules; no database. */

/** Who may see an order: its own school (the seller's), or the buyer in another school. */
export const orderVisible = (p: { schoolId: string; buyerSchoolId: string | null; buyerId: string }, schoolId: string, userId: string) =>
  p.schoolId === schoolId || (p.buyerSchoolId === schoolId && p.buyerId === userId);

/** Whether a listing may be offered to other schools, and why not. */
export function offerRefusal(o: { schoolOn: boolean; kind: string; sellerAge: number | null }): string | null {
  if (!o.schoolOn) return "Your school hasn't joined selling across schools.";
  if (o.kind !== "digital") return "Only digital items can be sold to other schools, since nothing can be handed over between schools.";
  if (o.sellerAge != null && o.sellerAge < 18) return "Students under 18 can only sell inside their own school.";
  return null;
}

/** Whether a buyer in one school may buy a listing from another. */
export function crossBuyRefusal(o: { buyerSchoolOn: boolean; sellerSchoolOn: boolean; crossSchool: boolean; kind: string; sellerIsMinor: boolean; status: string; buyerCurrency?: string; sellerCurrency?: string }): string | null {
  if (!o.buyerSchoolOn) return "Your school hasn't joined selling across schools.";
  // C-EDU-080: wallets hold the school's own currency, so items only travel between schools that use the same one.
  if (o.buyerCurrency && o.sellerCurrency && o.buyerCurrency !== o.sellerCurrency) return `This item is priced in ${o.sellerCurrency} and your school uses ${o.buyerCurrency}, so it can't be bought from here.`;
  if (!o.sellerSchoolOn || !o.crossSchool || o.kind !== "digital" || o.sellerIsMinor || o.status !== "live") return "This item is no longer available.";
  return null;
}
