/** Appeals against the school's dispute decisions (C-EDU-075). Pure rules; no database. */
export const APPEAL_HOURS = 72;
/** An appeal nobody decides within this many days leaves the first decision standing, so money is never held forever. */
export const APPEAL_DECIDE_DAYS = 7;

type Decided = { state: string; buyerId: string; sellerId: string; decidedAt: Date | null; decidedBy: string | null; appealedAt: Date | null; appealOutcome: string | null };

export const isDecided = (state: string) => state === "DISPUTE_RESOLVED_BUYER" || state === "DISPUTE_RESOLVED_SELLER";
/** Who lost the decision, and so may appeal. */
export const loserOf = (state: string): "buyer" | "seller" | null => (state === "DISPUTE_RESOLVED_BUYER" ? "seller" : state === "DISPUTE_RESOLVED_SELLER" ? "buyer" : null);
export const appealCloses = (decidedAt: Date) => new Date(decidedAt.getTime() + APPEAL_HOURS * 3600_000);

export function appealRefusal(p: Decided, viewer: string, now = new Date()): string | null {
  if (!isDecided(p.state) || !p.decidedAt) return "There's no decision here to appeal.";
  const loser = loserOf(p.state);
  if ((loser === "buyer" ? p.buyerId : p.sellerId) !== viewer) return "Only the side the decision went against can appeal.";
  if (p.appealedAt) return "This decision has already been appealed. Each side gets one appeal.";
  if (now > appealCloses(p.decidedAt)) return `Appeals close ${APPEAL_HOURS} hours after the decision.`;
  return null;
}

export function appealDecisionRefusal(p: Decided, viewer: string): string | null {
  if (!isDecided(p.state) || !p.appealedAt || p.appealOutcome) return "There's no open appeal here.";
  if (viewer === p.buyerId || viewer === p.sellerId) return "You can't decide an appeal on your own order.";
  if (viewer === p.decidedBy) return "Someone other than the person who made the first decision has to decide the appeal.";
  return null;
}

/** What the sweep does with a decided order: finish it once nothing can change it any more. */
export function sweepStep(p: Decided, now = new Date()): "finish" | "finish_lapsed" | null {
  if (!isDecided(p.state) || !p.decidedAt) return null;
  if (!p.appealedAt) return now > appealCloses(p.decidedAt) ? "finish" : null;
  if (!p.appealOutcome && now.getTime() > p.appealedAt.getTime() + APPEAL_DECIDE_DAYS * 86400_000) return "finish_lapsed";
  return null;
}
