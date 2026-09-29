---
tags: [brain, spec, tech-stack, decisions]
---

# Stack Decisions (owner-selected 2026-10-01)

Full Q&A with comparisons happened in chat; this is the binding record. Overrides spec §2 where noted. Part of [[index|🧠 Brain]] · See also [[tech-stack]], [[spec-roadmap]], [[roadmap]]

## Decided (locked)

| Aspect | Decision | Notes |
|---|---|---|
| ORM | **Prisma 7.10.0** (pinned stable) | Overrides spec Drizzle. `latest` tag pointed at 8.0.0-rc.19 — RC rejected for banking-grade correctness. |
| 3D engine | **Babylon.js** (keep `babylonjs` pkg) | Overrides spec R3F (§4.9/§12.6 to be amended). Client-only rule stands (see [[conventions]]). |
| Auth | **Better Auth** | Matches spec §5.2 mention. Install in auth phase, not now. |
| API style | **ConnectRPC** | Replaces spec REST+gRPC hybrid: Protobuf contracts with REST-compatible transport. Design detail (schemas, codegen) TBD. |
| Realtime | **Socket.io** | Matches spec §2.3. Install in communication phase. |
| Email | **SMTP direct first** (Nodemailer + direct SMTP/relay) | Owner: "can't SMTP work directly" — yes. Adapter pattern per spec §12.1; Resend/SES later only if deliverability demands. |
| Testing | **Vitest + RTL + Playwright** | Overrides spec Jest. Install with first testable phase. Gates stand: 80% unit, 100% financial logic (see [[spec-scale-data]]). |
| Repo + CI | **GitHub + GitHub Actions** | Spec allowed either; GitHub chosen. Remote + workflow not set up yet. |
| Phase-1 infra | **PG-only, grow per phase** | Queue/search/cache on Postgres (pg-boss, FTS, in-app) until a phase needs more. |
| Vector store | **pgvector in Postgres** | Overrides spec Pinecone. Zero new infra, portable. Needed Phase 6. |
| Versions | **Repo wins** | Next 16.3.8, React 19.2.8, Node 24. Spec §2.1 (16.0.8/19.2.1) to be bumped, not repo downgraded. |

## Deferred (owner: discuss later)

- **SMS provider** — candidates: Africa's Talking, Twilio, Termii/Arkesel, BMS Africa (spec-named, verify first).
- **Payments default** — candidates: Paystack-first (spec), Flutterwave-first, Stripe-first. Adapter pattern either way.
- **Object storage** — candidates: R2, S3, MinIO (spec), all via S3-compatible API.
- **Observability** — candidates: Sentry now, OTel self-hosted (spec), defer.

## Still open from §2 read-through

- GitHub remote URL + first Actions workflow (CI per spec §2.5).
- Node baseline: spec says 18+, env runs 24 — treat 20+ LTS as minimum when pinning.
