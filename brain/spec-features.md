---
tags: [brain, spec, features]
---

# Spec §4 — Core Features (35+ modules, 10 categories)

Source: spec §4. Each feature = own data model + API surface + access policies + UX benchmark.
Part of [[index|🧠 Brain]] · See also [[spec-roles]], [[spec-marketplace]], [[spec-security]]

## 4.1 Academic Management

- **Online classes** — video/audio, screen share, recording, whiteboard, breakouts (Zoom + Classroom).
- **E-exams** — banks, randomisation, proctoring, auto-grading, time limits (ProctorU) + **admissions pipeline**: Application → Review → Interview → Decision → Enrollment; statuses Applied / Under Review / Docs Missing / Interview Set / Interview Done / Payment Pending / Enrolled; 5-step form (Student Info, Academic, Guardian, Documents, Notes); Excel bulk import.
- **Timetable & calendar** — auto-scheduling, conflict detection, multi-class; **academic structure engine**: Nursery→University stages, levels, sections/streams, houses, per-class capacity.
- **Attendance** — present/late/absent, Mark-All-Present, date picker, analytics, biometric hook, alerts, per-student %.
- **Marks & grading hub** — weighted average, CA/exam split, A–F scales, GPA, class ranking, report-card formats, pass marks, publication control (auto-publish / admin approval / lock / parent notify).
- **Reports & results** — templated generation, PDF, email, approval workflow, per-student dossier, bulk print/email.
- **Performance metrics** — realtime dashboards, predictive scoring.
- **Multiple curriculums** — IB, IGCSE, CBSE, WAEC, + all national; **academic policy engine**: promotion average, max failed subjects, distinction threshold, core must-pass, carry-over, auto/manual promotion, subject categories (Core/Elective/Extra) + weighting.

## 4.2 Communication & Collaboration

Real-time chat (status, receipts, typing, role-scoped) · **SMS/email broadcasting** by audience (spec names BMS Africa gateway, credit tracking, delivery reports) · full email client · multi-channel notifications engine · events/RSVP · streaming (RTMP/WebRTC, VOD) · video conferencing (breakouts, waiting rooms, transcripts).

## 4.3 Social & Content

Social feed · education reels · professional network · **Pages** (site builder, custom domains) · **student enrolment 6-step wizard**: (1) Basic Info (photo…auto Student ID), (2) Admission (date/year/class/section/house/type/previous school), (3) Parents (multiple guardians, PRIMARY FEE PAYER toggle), (4) Health & Academic, (5) Logistics & Finance (transport/boarding, fee plan, scholarship, frequency), (6) Documents & Consent (enrolment consent, data privacy, media consent). Statuses DRAFT → CONSENT_GIVEN → ACTIVE. Tabbed full record, 58-field Excel/CSV import, actions (status change Active/Suspended/Graduated/Withdrawn/Pending, SMS/email).

## 4.4 Financial (detail in [[spec-marketplace]])

Fees & billing dashboard, invoicing, payments (spec names Paystack primary GHS/USD/NGN/ZAR, Flutterwave, Stripe, MTN/Vodafone MoMo, cash/bank), **drag-and-drop receipt designer**, per-stage fee pricing, scholarships, refunds/expenses · accounting ledger · **5-tier institutional subscriptions**: Trial free → Basic $25–50 → Standard $75–120 → Premium $200–350 → Enterprise custom · global marketplace · wallets/payouts · tax engine.

## 4.5 Storage & Resources

E-library · per-user/institutional cloud storage · **git-like resource versioning** · sharing links/expiry/tracking · learning-material repository.

## 4.6 Office & Dev Tools

In-browser docs/sheets/slides + collaboration · browser code editor/execution (CS education) · design tools · **AI workspace** (assistant, writing, summarise, code assist, tutoring).

## 4.7 Admin & System

**16-category settings**: Profile, Branding, Academic, Academic Structure, Attendance, Exams & Grading, Finance, Communication, Security & Privacy, Integrations, Transport, Hostel, Docs & Compliance, Automation, Backup & Data, Billing · user management (auto passwords, ban fields, `requiresPasswordChange`) · session control (view/terminate, device history, concurrency limits) · searchable audit logs (actor, IP, timestamp) · versioned public API (OpenAPI, webhooks, SDKs) · home/docs/onboarding.

## 4.8 Safety & Moderation (see [[spec-security]])

5-layer filter (CRITICAL, non-bypassable) · CSAM hash matching (CRITICAL) · plagiarism + AI-content detection (HIGH) · moderation queue + appeals · teacher+ child-safety override (CRITICAL) · age gates U13/13–17/18+ (CRITICAL).

## 4.9 Games & 3D (⚠ spec names React Three Fiber + Three.js — conflicts with installed `babylonjs`; flagged, see [[spec-roadmap]])

3D campus maps/tours · gamified modules · 3D/2D data viz (R3F + D3 + Recharts) · science sims · WebXR AR readiness.

## 4.10 Multi-curriculum & i18n

All standards (IB…Gaokao, ATAR, hundreds more) via flexible **curriculum ontology** (no hard-coded grades/subjects) · **20+ launch languages → 100+** (AI-assisted + human review) · full RTL · complex scripts (Devanagari, CJK, Thai, Georgian) · locale formatting · bidi text mixing.
