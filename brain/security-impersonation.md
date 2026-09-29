---
tags: [brain, security, auth, owner-requirement]
---

# Impersonation (owner-added, NOT in spec V5.0)

Verified 2026-10-01: zero spec hits (`impersonat`, `login as`, `switch user`, `sudo`, `on behalf of` all absent in the .docx). This note is the authoritative design draft.
Part of [[index|🧠 Brain]] · See also [[spec-security]], [[spec-roles]]

## Why it exists

Support and school admins must be able to see exactly what a user sees to diagnose issues (timetables, grades, fees, broken flows) without asking for passwords.

## Proposed secure design (pending owner decisions below)

- **Direction is strictly downward:** System Admin → Institution Admin and below; Institution Admin → own-institution staff/students/parents. **Never upward, never lateral-across-institution, never impersonate System Master.** Enforced by existing RBAC + ABAC institution scoping (cross-institution = hard block per §6.2).
- **Separate session kind:** impersonation mints a distinct session token carrying `(actor, subject, reason, expiry)`. ABAC gains an `isImpersonated` attribute so policies can restrict it. Shows distinctly in session control; one-click terminate by user, admin, or expiry.
- **Reason + time-box:** every session requires a reason (ticket ID); default 30-min expiry, auto-revoked, non-renewable without a new reason.
- **Audit:** session start/end + every action taken under impersonation written to the immutable audit log tagged with the **real actor** (never the subject). Tamper-proof per §6 (not even Master can alter).
- **Visible:** banner to the impersonator at all times ("acting as X"); notification to the impersonated user (and parent if minor, pending decision).
- **Never during impersonation:** password/MFA changes, payout/financial settlement, bulk export (>1000/hr already blocked), kill switches, break-glass, turning off the audit trail, weakening the content filter.

## Locked decisions (owner, 2026-10-01)

1. **Scope: full downward chain** — admins impersonate down their own chain (SysAdmin → InstAdmin and below; InstAdmin → own institution).
2. **Minors: allow, audit only** — students impersonable; every session + action audit-logged, no extra parental notice.
3. **Powers: full with audit** — impersonator may act fully as the subject; every action tagged to the real actor. Hard blocklist (§6-derived) still applies: passwords/MFA, payouts, bulk exports, kill switches, break-glass, audit/filter tampering.
4. **Approval: self-serve + reason** — typed reason required, 30-min non-renewable sessions.

Binds the auth & roles phase: session model must carry `(actor, subject, reason, expiry)` + `isImpersonated` ABAC attribute from day one.

## Implemented 2026-10-01

- Plugin sessions carry `impersonatedBy` (= actor id); reason captured in `AuditLog` (`auth.impersonate.start/end` with actor/target/reason).
- Enforcement: `POST /api/admin/impersonate` (downward `canImpersonate()` + reason ≥8 chars + audit → forwards to plugin endpoint); admin plugin perms scoped (master/sysadmin full, inst-admin non-admin targets, HOD+ none — Phase 1 admins-only).
- UX: console prompt-for-reason, global amber banner with one-click stop, 30-min sessions via `impersonationSessionDuration`.
- E2E (`scripts/e2e-auth.mts`) covers: reason-required, upward-blocked, audit-written, stop works. Pending green run (DB flakiness).
