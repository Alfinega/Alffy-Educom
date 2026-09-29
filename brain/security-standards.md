---
tags: [brain, security, standards, hardening]
---

# Global Standards Gap Analysis (researched 2026-10-01)

Versions verified: OWASP ASVS 5.0 (May 2025) · NIST CSF 2.0 + SP 800-63-4 (Aug 2025) + SP 800-207 + SSDF · ISO/IEC 27001:2022 (+Amd 1:2024) · PCI DSS v4.0.1 (all reqs mandatory since 31 Mar 2025) · EU DSA minor-protection guidelines (Jul 2025) · SLSA v1.1 + SBOM.
Part of [[index|🧠 Brain]] · See also [[spec-security]], [[security-impersonation]]

## Where the spec already exceeds norms

Kill-switch hierarchy with dual control · audit log immutable even against System Master · write-once exam submissions · non-bypassable content filter · compliance-first payment activation per jurisdiction · cross-institution hard blocks · graduated penalties with remediation-first posture.

## Gaps → upgrades (binding proposals; owner to ratify)

| Standard | Core demand | Spec status | Upgrade to exceed |
|---|---|---|---|
| OWASP ASVS 5.0 | ~350 reqs L1–L3 | Partially implied | Adopt as test plan: **L2 platform-wide, L3 for wallet/escrow/auth**; gate phases on it |
| NIST 800-63-4 identity | AAL1–3, phishing-resistant at AAL2+ | MFA menu, no levels | **Privileged roles (L1–5): FIDO2/passkeys mandatory**; staff min AAL2; students min AAL1 |
| NIST 800-63B passwords | NO composition rules; length + breach-corpus check | ⚠ Spec demands "complexity rules" — **correct this**: 12-char min + breach check, no complexity theater | Exceeds by being modern, not stricter |
| NIST 800-63 OTP | SMS deprecated/restricted | SMS OTP allowed for all | **SMS never a sole factor for staff+** (SIM-swap); students/parents only |
| Zero trust (800-207) | Verify every request, assume breach | Declared, edge middleware | Add mTLS service-to-service at split + admin IP-allowlist option per institution |
| Step-up auth (800-63 + PSD2-SCA) | Re-auth for sensitive ops | Only privileged login | **Step-up MFA for: payouts, exports, role changes, kill switches, impersonating privileged accounts**; SCA-style for settlements over threshold + new payees |
| PCI DSS v4.0.1 | MFA expansion, e-commerce script integrity (Req 11.6.1) | PAN never touched; adapters | Add **payment-page script inventory + integrity monitoring**; quarterly ASV scans from marketplace launch |
| Separation of duties (SOC2/27002) | No single actor end-to-end on money | Dual-auth only for bulk delete | **Payout initiator ≠ approver above threshold**; daily ledger↔provider reconciliation |
| ISO 27701/27018 privacy | PII lifecycle, cloud PII | GDPR matrix, retention carve-outs | **Data classification tiers** (Public/Internal/Confidential/Restricted) + **per-tenant keys + crypto-shredding** for provable erasure + national-ID tokenization + key-rotation schedule |
| DSA minors (2025) + UK AADC + IEEE 2089 | No profiling of minors, high-privacy defaults, no dark patterns | Age gates, consent, CSAM | **U18: no behavioral profiling/targeting, chronological feed defaults, DPIA per minor-touching feature, age assurance proportionate** (no excessive ID collection) |
| SLSA / SSDF / SBOM | Provenance, signed builds, ingredient lists | allowScripts + lockfile (good start) | **SLSA L2 via GitHub attestations, SBOM per release, OSV/`npm audit` in CI, secret push-protection, signed commits for prod** |
| SSDF gates | Threat-model + pen-test per release | Quality gates exist | **Threat model per phase + pen-test per phase gate + annual; vuln SLAs (critical/high/medium defined); bug bounty before scale** |
| CSF Recover/SOC2 ops | Backups, IR, change mgmt | PIT restore, audit pipeline | **Immutable backups + quarterly restore drills + published RPO/RTO; incident-response plan + tabletops; protected main + required reviews + prod deploy approvals; quarterly access recertification; status page** |
| AI RMF (Phase 6) | Map-measure-manage AI risk | AI features listed, no controls | **Prompt-injection defenses, output filtering, no PII in prompts without consent, eval harness for tutoring/recommendations** |
| Transparency | security.txt, disclosure | Absent | **`/security` page, `security.txt`, responsible-disclosure policy from website phase** |

## Spec corrections required (conflicts found)

1. **Password policy (§5.3):** drop "complexity rules" → length (12+) + breach-corpus screening at set + login.
2. **SMS OTP:** demote to students/parents; staff+ need app/WebAuthn factors.
3. **Privileged MFA (§5.1–5.2):** narrow "any MFA" to phishing-resistant (FIDO2) for L1–L5.
