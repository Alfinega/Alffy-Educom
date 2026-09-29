---
tags: [brain, spec, architecture, data]
---

# Spec §8–9 — Scale Design, Data Architecture, Entities

Source: spec §8 + §9. Tech-vendor picks (§8.2 table, §2) excluded — pending design. Concepts below are vendor-neutral.
Part of [[index|🧠 Brain]] · See also [[spec-vision]], [[spec-marketplace]], [[roadmap]]

## Philosophy (§8.1)

Progressive architecture: **start correct and simple; Phase 1 must leave global scale open**. Multi-tenant with **per-institution isolated databases** (spec: Neon branches; mechanism TBD in design) + **dynamic DB resolver** (subdomain → school DB) + central control plane (provisioning, billing, monitoring, domains). **School provisioning = automated 6-step pipeline**: create isolated DB → deploy schema → configure auth → seed defaults (year + settings) → billing/subscription → onboarding email with admin credentials. Each school gets unique subdomain slug.

## Data sovereignty (§8.3, 195+ nations)

Citizens' personal data in home-nation cluster by default · cross-border only if legal + consented · per-jurisdiction compliance profiles · legal-hold isolation · erasure propagates everywhere within SLA.

## Performance targets (§8.4/§11.1)

Phase 1: 10k+ concurrent, p95 API <500ms, initial load <2s, DB p95 <100ms, 99.5% uptime, 100k+ websockets, <0.1% errors. Full scale: 50M+ concurrent, p95 <200ms edge, <1s loads, 99.99%, 100M+ websockets, <0.01% errors.

## Protocol strategy (§8.5, pattern-level)

Public/third-party/webhooks = REST-JSON · internal services = gRPC/Protobuf (+mTLS mesh) · AI = gRPC streaming · live media = WebRTC + gRPC signalling · admin = REST/GraphQL.

## Data hierarchy (§9.1)

Platform(System) → Institution → Campus → Department → Class → Enrolment (student-class mapping) → User. **Every entity carries tenancy + audit + erasure path from inception**; no personal-data entity without GDPR/COPPA assessment. Correctness > query convenience.

## Core entities (§9.2)

Users · Institutions · Campuses · Classes · Curriculum · Enrolments · Exams (banks, submissions, proctor logs) · Messages (E2EE keys) · Transactions · Marketplace listings · Resources (versioned) · Audit logs (write-once) · Subscriptions · Wallets · Sessions (device, geo, MFA, expiry).

## DB optimisation (§9.3)

Composite indexes (institution/campus/class/user/created_at) · time-partition big tables · denormalise read-heavy paths · prepared statements only · pooled connections · query budgets + plan review in CI · analytics on replicas only · canary records vs silent corruption.

## Quality gates (§11.2, binds all phases)

80%+ unit coverage (**100% for financial logic**) · <1 critical bug/1k LOC · zero critical vulns in prod · CSAM 100% · filter FP <2% · 100% audit completeness. Adoption: NPS >50, satisfaction >4.5/5, cohort retention, <1% disputes.
