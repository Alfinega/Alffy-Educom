---
tags: [brain, roadmap]
---

# Roadmap

Part of [[index|🧠 Brain]] · See also [[project-overview]], [[architecture]]

Owner-confirmed build order:

1. **Landing site** — public marketing pages for Alffy Educom — [x] built + expanded 2026-10-01: `/`, `/platform`, `/institutions`, `/pricing`, `/safety`, `/about`, `/signin` placeholder (all static, `build` clean)
2. **Auth & roles** — login + roles — [~] built 2026-10-01 (Better Auth: password+OTP+TOTP, RBAC, ban, impersonation, audit, admin console, seed). Binding constraints: Better Auth, FIDO2-for-privileged (deferred — no plugin in v1.7, TOTP interim), SMS-scope, step-up ops, impersonation model. E2E pending (Neon flakiness during test window).
3. **Enrolment flow** — student sign-up + course enrolment
4. **Course catalog** — browse and manage courses/programs

## Prerequisites (do first)

- [x] Pick database + ORM now — owner chose **Neon-hosted PostgreSQL (portable, standard Postgres) + Prisma**. Scaffolded 2026-10-01 (Prisma 7.10.0, `pg` adapter, `src/lib/db.ts`); **live Neon DB connected same day (PG 17.11, us-east-1)** — pooled URL for runtime, direct URL for migrations. First migration runs when initial models land.
- [x] Await details for phase 1 — **master spec V5.0 received 2026-10-01**, extracted to `brain/spec-*.md`.
- [x] Owner ruling (2026-10-01): **website first** (chat order governs); platform phases begin after the site ships. Conflict recorded in [[spec-roadmap]].

## Rules

- Build phases strictly in order unless the owner reorders.
- No phase starts until its details are given — record details in this note when they arrive.
