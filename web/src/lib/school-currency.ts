import "server-only";
import { count, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { audit } from "./audit";
import { UserError } from "./errors";
import { countryChangeRefusal, countryOf, fxRates, type FxRates } from "./currency";

type Actor = { user: { id: string }; school: { id: string; country: string; currency: string } | null; impersonation?: { id: string; by: { id: string } } | null };

/** How many records hold an amount in the school's currency (fee items, invoices, payments, top-ups, expenses, payroll, prices). */
export async function moneyRecordCount(schoolId: string): Promise<number> {
  const tables = [s.feeItems, s.invoices, s.payments, s.walletTopups, s.expenses, s.payrollRuns, s.listings, s.courses, s.creatorPlans] as const;
  const counts = await Promise.all(tables.map(async (t) => (await db.select({ n: count() }).from(t).where(eq(t.schoolId, schoolId)))[0]?.n ?? 0));
  return counts.reduce((a, n) => a + Number(n), 0);
}

/** Moves a school to another country and its currency, only while no money has been recorded (C-EDU-080). */
export async function changeSchoolCountry(ctx: Actor & { school: { id: string; country: string; currency: string } }, to: string) {
  const refusal = countryChangeRefusal({ from: ctx.school.country, to, moneyRecords: await moneyRecordCount(ctx.school.id) });
  if (refusal) throw new UserError(refusal);
  const c = countryOf(to)!;
  await db.update(s.schools).set({ country: c.code, currency: c.currency }).where(eq(s.schools.id, ctx.school.id));
  await audit(ctx, "school.country.change", "school", ctx.school.id, { from: { country: ctx.school.country, currency: ctx.school.currency }, to: { country: c.code, currency: c.currency } });
  return c;
}

/** The reference rates a System Master keeps: UGX for one unit of each currency. */
export async function fxOf(): Promise<FxRates> {
  const [row] = await db.select({ value: s.platformSettings.value }).from(s.platformSettings).where(eq(s.platformSettings.key, "fx"));
  return fxRates(row?.value);
}

export async function saveFx(ctx: { user: { id: string } }, rates: Record<string, number>, setOn: string) {
  const value = fxRates({ rates, setOn });
  const before = await fxOf();
  await db.insert(s.platformSettings).values({ key: "fx", value, updatedBy: ctx.user.id })
    .onConflictDoUpdate({ target: s.platformSettings.key, set: { value, updatedBy: ctx.user.id, updatedAt: new Date() } });
  await audit({ ...ctx, school: null }, "platform.fx.update", "platform_settings", "fx", { before, after: value });
  return value;
}
