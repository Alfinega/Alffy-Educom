---
tags: [brain, spec, security, auth]
---

# Spec §5–6 — Auth, Security, Failsafe, Kill Switches

Source: spec §5 + §6. Security is a **structural property, not a feature layer**. Failsafe audit records are immutable, signed, external — **no one incl. System Master can alter/delete**.
Part of [[index|🧠 Brain]] · See also [[spec-roles]], [[spec-features]], [[security-impersonation]] (owner-added, not in spec)

## Auth & MFA (§5) — binds [[spec-roadmap]] Phase 2 auth work

- **MFA methods** (per-institution configurable): email token · SMS OTP (6-digit, 5-min) · TOTP · OAuth2/SSO (Google, Microsoft, SAML) · QR login · WebAuthn biometrics · barcode · magic link · 10 backup codes.
- **Flows** — register: email verify → SMS/biometric → activation → MFA setup. Login: password → MFA select → tokens → session. Session mgmt: rotation, device fingerprinting, ban/suspension (spec names Better Auth — vendor pick, revisit in design).
- **Privileged login:** Master/Admin **always MFA**, no remembered-device bypass.
- **Standards (RATIFIED 2026-10-01, override spec where noted):** AES-256 at rest · TLS 1.3 only · chat E2EE · **passwords: 12-char min + breach-corpus screening at set and login, NO composition rules** (spec "complexity rules" corrected per NIST 800-63B) · **SMS OTP only for students/parents; staff+ need app/WebAuthn factors** · **privileged roles (L1–L5): phishing-resistant FIDO2/passkeys mandatory** · zero-trust + edge middleware (auth, session, rate limit, **subdomain → school DB resolver**) · server-side validation · strict CORS · per-user/IP rate limits · parameterised queries only.
- **Compliance:** GDPR · UK GDPR · FERPA · COPPA (U13 = parental consent) · PIPL (China data stays in China) · India DPDP · LGPD · PIPEDA · AU Privacy Act · RU 242-FZ (localisation) · POPIA.

## Kill switches (§6.1) — binds permission matrix in [[spec-roles]]

L0 full-platform (Master biometric+OTP+second-Master confirm) · L1 regional · L2 institutional (read-only preserved) · L3 feature · L4 user (graduated).

## Security triggers → auto-response (§6.2)

5 fails/2min → backoff+CAPTCHA · 50+ fails/5min cross-IP → IP block · impossible travel (>500km/1h) → freeze+MFA · new-country+device+odd-time → MFA+notify · token replay → kill token family · privileged login → always MFA · export >1000 records/hr → block+audit · cross-institution access → hard block · bulk delete >100 → dual authorisation.

## Penalties (§6.3) — remediation first, all Warning+ immutable-logged

- **User ladder:** Warning → feature restriction (24h–30d) → suspension (read-only; notify parent if minor) → lock → termination (irreversible below SysAdmin).
- **Institution ladder:** compliance warning (30d) → feature suspension → onboarding freeze → read-only → full suspension → termination (export, purge after retention).

## Emergency overrides (§6.4)

Break-glass (sealed credential, 4h sessions, post-incident review) · legal hold (freezes deletion; gag-order aware) · data recovery (dual-auth PIT restore; **cannot restore GDPR-erased data**) · child safety (any Teacher+ flags → instant escalation) · nation-state compliance (per-jurisdiction isolated API, full audit).

## Exam failsafe (§6.5, CRITICAL)

30s auto-save (local + server) · 10-min session resurrection · proctor-failure degrades (never terminates) · auto time compensation · **write-once submissions — unmodifiable by anyone incl. Master**.

## Content filter (§6.6) — ABSOLUTE RULE

5 layers: hash/CSAM/malware → AI analysis → context → community signals → human queue. **Non-bypassable by any role** except formal break-glass + external audit. Institutions may only go **stricter** than platform minimums.

## Child safety commitments (§12.3, non-negotiable)

CSAM detection ships **Phase 1 before any media upload** · U13 = verifiable parental consent (technical enforcement) · server-side age gating on every account · COPPA/GDPR-Art-8 hard requirements.
