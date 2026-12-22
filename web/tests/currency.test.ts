import { test } from "node:test";
import assert from "node:assert/strict";
import { countryChangeRefusal, currencyOf, fxRates, normalisePhone, toUgx, ugandanTax } from "../src/lib/currency";
import { formatMoney, moneyByCurrency } from "../src/lib/money";
import { crossBuyRefusal } from "../src/lib/market-cross";
import { airtelCountry, localMsisdn } from "../src/lib/providers";
import { payslip } from "../src/lib/payroll";

test("each country has its currency; unknown falls back to UGX", () => {
  assert.equal(currencyOf("UG"), "UGX");
  assert.equal(currencyOf("KE"), "KES");
  assert.equal(currencyOf("RW"), "RWF");
  assert.equal(currencyOf("ZZ"), "UGX");
  assert.equal(ugandanTax("UG"), true);
  assert.equal(ugandanTax("KE"), false);
});

test("phone numbers are read for the school's country", () => {
  assert.equal(normalisePhone("0772 123456", "UG"), "+256772123456");
  assert.equal(normalisePhone("256772123456", "UG"), "+256772123456");
  assert.equal(normalisePhone("+256-772-123456", "UG"), "+256772123456");
  assert.equal(normalisePhone("0712 345678", "KE"), "+254712345678");
  assert.equal(normalisePhone("+254712345678", "KE"), "+254712345678");
  assert.equal(normalisePhone("0772 123456", "KE"), "+254772123456");
  assert.equal(normalisePhone("+256772123456", "KE"), null); // a Ugandan number is not a Kenyan one
  assert.equal(normalisePhone("79 123 456", "BI"), "+25779123456"); // Burundi: 8 digits
  assert.equal(normalisePhone("0772 12345", "UG"), null);
  assert.equal(normalisePhone("abc", "UG"), null);
  assert.equal(normalisePhone("0772123456", "ZZ"), null);
});

test("money shows in the school's currency, and mixed totals are kept apart", () => {
  assert.match(formatMoney(12500), /USh\s?12,500/);
  assert.match(formatMoney(12500, "KES"), /KES\s?12,500/);
  assert.equal(moneyByCurrency([{ amount: 100, currency: "KES" }, { amount: 5, currency: "UGX" }, { amount: 50, currency: "KES" }]).replace(/\s/g, " "), `${formatMoney(5)} + ${formatMoney(150, "KES")}`.replace(/\s/g, " "));
});

test("reference rates: only known currencies, positive, and UGX never needs one", () => {
  const fx = fxRates({ rates: { KES: 28.5, TZS: "1.4", UGX: 99, XXX: 3, RWF: -1, BIF: 0 }, setOn: "2026-12-22" });
  assert.deepEqual(fx.rates, { KES: 28.5, TZS: 1.4 });
  assert.equal(fx.setOn, "2026-12-22");
  assert.equal(toUgx(1000, "UGX", fx), 1000);
  assert.equal(toUgx(1000, "KES", fx), 28500);
  assert.equal(toUgx(1000, "RWF", fx), null);
});

test("a school can change country only before any money is recorded", () => {
  assert.equal(countryChangeRefusal({ from: "UG", to: "KE", moneyRecords: 0 }), null);
  assert.match(countryChangeRefusal({ from: "UG", to: "KE", moneyRecords: 3 })!, /already recorded money/);
  assert.match(countryChangeRefusal({ from: "UG", to: "UG", moneyRecords: 0 })!, /already/);
  assert.match(countryChangeRefusal({ from: "UG", to: "ZZ", moneyRecords: 0 })!, /from the list/);
});

test("no cross-school purchase between currencies", () => {
  const base = { buyerSchoolOn: true, sellerSchoolOn: true, crossSchool: true, kind: "digital", sellerIsMinor: false, status: "live" };
  assert.equal(crossBuyRefusal({ ...base, buyerCurrency: "UGX", sellerCurrency: "UGX" }), null);
  assert.match(crossBuyRefusal({ ...base, buyerCurrency: "UGX", sellerCurrency: "KES" })!, /priced in KES/);
});

test("Airtel references carry the country outside Uganda", () => {
  assert.equal(airtelCountry("AIR0123456789abcdef0123"), "UG");
  assert.equal(airtelCountry("AIRKE0123456789abcdef01"), "KE");
  assert.equal(localMsisdn("+254712345678", "KE"), "712345678");
  assert.equal(localMsisdn("+256772123456"), "772123456");
});

test("PAYE and NSSF only for Ugandan schools", () => {
  const ug = payslip({ basic: 1_000_000, allowances: [], deductions: [] });
  const ke = payslip({ basic: 1_000_000, allowances: [], deductions: [{ name: "PAYE (Kenya)", amount: 100_000 }], statutory: false });
  assert.ok(ug.paye > 0 && ug.nssfEmployee === 50_000);
  assert.equal(ke.paye, 0);
  assert.equal(ke.nssfEmployee, 0);
  assert.equal(ke.nssfEmployer, 0);
  assert.equal(ke.net, 900_000);
});
