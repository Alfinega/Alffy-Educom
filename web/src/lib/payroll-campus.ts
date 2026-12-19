/* Payroll totals per campus (pure). Staff on every campus (no campus) are listed as "Every campus". */
export function campusTotals(rows: { campusId: string | null; gross: number; net: number; employer: number }[], campuses: { id: string; name: string }[]) {
  const groups = new Map<string, { key: string; name: string; staff: number; gross: number; net: number; cost: number }>();
  for (const r of rows) {
    const key = r.campusId ?? "none";
    const g = groups.get(key) ?? { key, name: r.campusId ? campuses.find((c) => c.id === r.campusId)?.name ?? "Campus removed" : "Every campus", staff: 0, gross: 0, net: 0, cost: 0 };
    g.staff += 1; g.gross += r.gross; g.net += r.net; g.cost += r.gross + r.employer;
    groups.set(key, g);
  }
  return [...groups.values()].sort((a, b) => (a.key === "none" ? 1 : b.key === "none" ? -1 : a.name.localeCompare(b.name)));
}
