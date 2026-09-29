---
tags: [brain, spec, roadmap]
---

# Spec §10–12 — Implementation Phases, Policies, Platform Decisions

Source: spec §10 + §12. Binds [[roadmap]] (⚠ order conflicts with chat-confirmed order — see below).
Part of [[index|🧠 Brain]] · See also [[spec-vision]], [[spec-security]], [[spec-scale-data]]

## Strategy

28 weeks, 6 sequential phases, each independently deployable; no phase starts until prior passes quality gates. Correctness/security/soundness > completeness at every boundary. **Child-safety infra (filter L1 + CSAM) ships Phase 1 regardless of scope changes.**

## Phases

1. **Foundation (wks 1–4):** core schema (users, institutions, campuses, classes, enrolments, audit, sessions) · auth + MFA (email/TOTP/SMS) + sessions · RBAC/ABAC foundation · core REST+gRPC API + OpenAPI · component library/design tokens · L3–L4 kill switches + triggers + audit pipeline · **content filter L1 + CSAM**.
2. **Academic Core (5–8):** timetable · attendance (geo+QR, biometric hook) · online classes (WebRTC parity) · gradebook · report gen + PDF · curriculum ontology (IB/IGCSE/CBSE first) · e-exam foundation + auto-save failsafe.
3. **Communication (9–12):** E2EE chat · email client · notifications engine · events · filter L2–L3 · social feed v1.
4. **Financial & Marketplace (13–16):** wallets + escrow ledger · fees/billing + payment adapter · subscriptions + dunning · marketplace v1 (cleared regions only) · tax engine · accounting.
5. **Social, Content & Storage (17–20):** reels · streaming (RTMP→HLS, VOD) · e-library · cloud storage · git-like resources · professional network · pages builder.
6. **Advanced & Platform (21–28):** proctoring · AI layer · office/dev tools · games/3D · analytics · multi-region + sovereignty routing · marketplace expansion · SSO/SAML.

## ⚠ Roadmap conflict (needs owner ruling)

- **Chat-confirmed:** landing site → auth & roles → enrolment → course catalog ("wait for details").
- **Spec §10:** foundation (schema+auth+RBAC first) → academic → communication → financial → social → advanced. No standalone "landing site" phase (closest: §4.7 Home + Documentation).
- Do not start building until owner rules which order governs.

## Cross-cutting constraints (§12)

- **Integrations:** adapter/interface pattern + local/mock defaults · GDPR/DPA-gated providers · TLS + least-privilege + audit · per-institution opt-in + consent · validated-provider registry + integration tests + flags.
- **Platform, not product (§12.4):** commission + SaaS + API tiers · open API + webhooks + SDKs + docs from day one · technically-enforced platform rules · GTM = institutional sales + dev ecosystem + creators.
- **Offline/PWA (§12.5):** optimistic writes + conflict resolution (LWW default, merge for collab docs) · offline: timetable, assignment read, exam local-save, notes · online-only: live classes, realtime chat, payments, proctored exams.
- **R3F use cases (§12.6):** 3D campus maps/tours · science sims · 3D data viz · gamified modules · WebXR-ready. (⚠ conflicts with installed `babylonjs` — owner to rule in design.)
