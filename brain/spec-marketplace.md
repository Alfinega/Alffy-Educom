---
tags: [brain, spec, marketplace, finance]
---

# Spec §7 + §12.2 — Marketplace, Money, Subscriptions

Source: spec §7 + §12.2. Finance is **first-class, banking-grade**. Three non-negotiables: (1) funds correctness — never wrong even transiently; (2) compliance-first activation per jurisdiction; (3) full auditability, double-entry everything.
Part of [[index|🧠 Brain]] · See also [[spec-features]], [[spec-scale-data]]

## Catalogue (§7.1)

Courses · resources · assessments · media · live sessions · subscriptions · software/tools · institutional licences (seat-based) · bundles · certified content (restricted).

## Seller tiers (§7.2)

Individual (standard fee; KYC + bank + T&C) · Verified Educator (reduced; +credential) · Institutional (negotiated; admin auth + KYC) · Verified Publisher (lowest; agreement + certification + audit) · Platform/Alfinega content (0%).

## Money movement

- **Payment methods (§7.3.1):** cards via tokenised adapter (spec names Paystack primary, Flutterwave, Stripe; card data never touches servers) · mobile money (M-Pesa, MTN MoMo/Vodafone, Airtel) · bank transfer/SEPA/ACH/BACS · wallet balance (instant, zero cost) · cash/bank offline recording. Crypto + BNPL explicitly **out of scope Phase 1**.
- **Transaction state machine (§7.3.2):** PENDING → AUTHORISED → CAPTURED (escrow) → DELIVERY_CONFIRMED → SETTLED (fee deducted) → PAYOUT_REQUESTED → PAYOUT_PROCESSING → PAYOUT_COMPLETE; side states DISPUTED / REFUNDED / FAILED / VOIDED / CANCELLED. No skipped states, no silent reversals.
- **Escrow (§7.3.3):** segregated ledger, never comingled. Delivery confirm: download auto (event or 48h) · course auto (first access or 72h) · live manual (24h, auto 48h) · subscription per-cycle · institutional licence manual · disputed held indefinitely.
- **Disputes (§7.3.4):** 14d window (30d unconfirmed), 7-step flow raise→freeze→seller response (48h, silence = buyer wins)→review→resolve→execute→single appeal (7d). Target <1%.

## Wallet — ENGINEERING INVARIANT (§7.4)

> Balance is a **computed aggregate, never a stored field**. Every mutation = double-entry ledger inserts. Row-locking on insert, never app-level checks.

- **Ledger fields:** uuid · user_id · transaction_id (nullable) · CREDIT|DEBIT · DECIMAL(19,4) base-currency amount (never float) · ISO currency · locked fx_rate · balance_after (audit only) · category (PURCHASE|SALE|REFUND|PAYOUT|FEE|ADJUSTMENT|ESCROW_HOLD|ESCROW_RELEASE) · immutable UTC timestamp · initiating role · notes.
- **Payouts:** $10-equiv default threshold · instant/daily/weekly/monthly · bank|MoMo|wallet · daily 02:00 UTC batch, instant <15min · auto withholding tax · 3 retries/24h backoff → support queue.
- **FX:** base USD (Master-configurable), display converted on cached 4h rates, settlement in base, tx-time rate locked immutable.

## Subscriptions (§7.5)

Types: platform (Free/School/Enterprise/National) · creator · course · institutional · department · API (metered/flat). Dunning: retry +3d/+7d/+14d → PAST_DUE (suspend, not cancel) → reactivate on payment fix. Cancelled retained **indefinitely** (tax/audit).

## Revenue (§7.6)

Marketplace % fee · SaaS tiers · API fees · promoted listings · processing passthrough.

## Compliance (§7.7 + §12.2) — HARD GATES, not aspirations

MSB/licence per country (**unlicensed = criminal offence**; enforced via clearance registry) · PCI-DSS (adapter only) · AML/CTF + SAR + compliance officer · KYC before first payout (EDD for high-volume) · VAT/GST facilitator rules + edu exemptions · 7-yr financial retention (**overrides GDPR erasure**) · jurisdiction-aware refunds (EU 14-day cooling-off). Escrow accounts legally segregated from day one. Financial code: **100% unit-test coverage** target; serialisable txns; zero rounding tolerance.

## Financial data entities (binds [[spec-scale-data]])

Transactions (payer/payee/amount/type/status/escrow/tax/audit) · Wallets · Subscriptions · Marketplace listings · Audit logs (write-once).
