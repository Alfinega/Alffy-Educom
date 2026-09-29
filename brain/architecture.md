---
tags: [brain, architecture]
---

# Architecture

Part of [[index|🧠 Brain]] · See also [[project-overview]], [[tech-stack]], [[conventions]]

## Entrypoints

```text
src/app/layout.tsx    → root layout (Geist fonts, html/body shell)
src/app/page.tsx      → route `/` (default export `Home`)
src/app/globals.css   → Tailwind v4 entry, imported by layout
src/app/signin/page.tsx → route `/signin` (placeholder — real auth lands in auth & roles phase)
src/app/platform/page.tsx → route `/platform` (10 module categories from spec §4)
src/app/institutions/page.tsx → route `/institutions` (8 institution types + role portals)
src/app/pricing/page.tsx → route `/pricing` (5 tiers + FAQ from spec §4.4/§7.5)
src/app/safety/page.tsx → route `/safety` (filter layers, auth, compliance table)
src/app/about/page.tsx → route `/about` (vision pillars + build milestones)
src/app/courses/page.tsx → public `/courses` (PUBLISHED catalog from live DB, sign-in CTA)
src/app/error.tsx → segment error boundary ("use client"; Try again via `reset()`; `console.error` hook reserved for Sentry/OTel)
src/app/not-found.tsx → 404 page with section shortcuts
src/app/global-error.tsx → root failure fallback (own `<html>/<body>`, inline styles — no globals dependency)
src/app/security/page.tsx → public `/security` posture + disclosure policy
src/app/security.txt/route.ts → serves `/security.txt`, rewritten from `/.well-known/security.txt`
src/app/dashboard/enrolments/page.tsx → list + stats (role/institution-scoped, ?status filter)
src/app/dashboard/enrolments/new/page.tsx → 6-step wizard ("use client": meta dropdowns → POST DRAFT → PATCH consents/guardians)
src/app/dashboard/enrolments/[id]/page.tsx + actions.tsx → tabbed record + status/consent island
src/app/dashboard/admissions/page.tsx + actions.tsx + apply-form.tsx → pipeline board (7 columns + moves) + lodge form
src/app/dashboard/courses/page.tsx + forms.tsx + enrol-button.tsx → catalog (search, programs, create forms, student Enrol)
src/app/dashboard/courses/[id]/page.tsx + manage.tsx → detail (modules, seats) + publish/archive/modules/enrol island
src/app/api/applications(+/[id]) → pipeline list/lodge + guarded status moves (audited)
src/app/api/enrolments(+/[id]) → records list/open-DRAFT + wizard/status/consent/guardian PATCH (audited)
src/app/api/courses(+/[id],/[id]/enrol) → catalog browse/create/edit/publish + capacity-guarded self-enrol, complete/withdraw (audited)
src/app/api/programs(+/[id]) → program CRUD, delete only empty DRAFT (audited)
src/app/api/meta → form dropdowns (campuses/years/levels/classes/curricula)
src/app/api/guardians + /api/classes → directory + staff-lane create (audited)
src/lib/enrolment.ts → pipeline/wizard machines, triple-consent gate, Student-ID gen, RBAC (+ enrolment.test.ts)
src/lib/catalog.ts → course lifecycle, course-enrolment machine, slugify, RBAC (+ catalog.test.ts)
src/lib/api-guard.ts → session + role allowlist + institution scoping (master/sysadmin ?institutionId, others pinned)
`next.config.ts` → HSTS, nosniff, DENY framing, strict referrer, locked-down permissions-policy on `/:path*`
`.github/workflows/ci.yml` → verify (install, tsc, lint, build, `npm audit --audit-level=high`) + CycloneDX SBOM artifact; `.github/dependabot.yml` → weekly npm
src/components/site-navbar.tsx → page links (Platform, Institutions, Pricing, Safety, About) + Sign in → /signin
src/components/page-hero.tsx → shared eyebrow/title/lede header for content pages
src/components/site-footer.tsx → shared footer (Alfinega ownership line)
public/*              → served statically, referenced via `next/image`
```

- App Router only. New route = new folder under `src/app/` with `page.tsx`.
- No `pages/` dir, no API routes, no middleware, no `loading.tsx` / `error.tsx` yet.
- `layout.tsx:20` — `RootLayout({ children }: LayoutProps<"/">)` wraps all routes.

## Data flow

None yet — static server component page. No fetching, no state, no server actions.

## Database wiring (scaffolded, no live DB)

```text
prisma/schema.prisma   → generator (prisma-client → src/generated/prisma) + postgresql datasource, NO models yet
prisma7.config.ts      → CLI config: schema path, migrations path, DIRECT_URL (unpooled — migrations bypass pgbouncer)
src/lib/db.ts          → PrismaClient singleton (dev HMR-safe) + PrismaPg adapter on DATABASE_URL (pooled); throws if unset
.env / .env.example    → DATABASE_URL (pooled, app runtime) + DIRECT_URL (unpooled, migrations). `.env` gitignored, secrets never in docs.
```

- Live DB connected 2026-10-01: Neon Postgres 17.11 (us-east-1). Both paths verified (`prisma db execute` + `pg` Pool `SELECT version()`).
- Prisma 7 requires a driver adapter at runtime (`new PrismaClient({ adapter })`) — never `new PrismaClient()`.

- Prisma 7 requires a driver adapter at runtime (`new PrismaClient({ adapter })`) — never `new PrismaClient()`.
- After any schema edit: `npx prisma validate` → `npx prisma generate` (regenerates `src/generated/prisma`, gitignored).
- Migrations (`npx prisma migrate dev`) only once a real Neon URL is in `.env`.
- Live DB connected 2026-10-01: Neon Postgres 17.11 (us-east-1). `DATABASE_URL` pooled (runtime) + `DIRECT_URL` unpooled (`prisma7.config.ts`).

## Enrolment + catalog data (built 2026-10-04, migration `20261004000000_enrolment_catalog`)

```text
prisma/schema.prisma   → + Campus, AcademicYear, SchoolLevel, SchoolClass, Guardian,
                          Application (9-status pipeline), Enrolment (+ EnrolmentGuardian,
                          triple consents, auto studentIdNumber), Curriculum (platform-wide:
                          IB/IGCSE/CBSE/WAEC/NATIONAL/AP seeded), Program, Course,
                          CourseModule, CourseEnrolment. All carry institutionId + audit via API.
src/lib/dashboard-stats.ts → + getEnrolmentStats / getCatalogStats (school dashboard panels)
```

- Migration workflow note: `migrate dev` shadow DB still replays the inverted
  history (`20260929 role_refinement` ALTERs `user` before `20261001 auth_foundation`
  CREATEs it) and fails with P3006/P3018. Workaround used: `migrate diff
  --from-config-datasource --to-schema … --script` → `db execute --file` →
  `migrate resolve --applied`. Do NOT run plain `migrate dev` until the two old
  migration dirs are reordered/squashed.
- Live DB: Neon PG 17.11, `migrate status` clean (3 migrations).

## Auth wiring (Better Auth 1.7, all built 2026-10-01)

```text
src/lib/auth.ts          → betterAuth config: email/password (12+, verified), emailOTP, TOTP, admin, HIBP; rate limits (5 signins/2min…); ban hook on session create
src/lib/auth-client.ts   → react client (emailOTP + twoFactor + admin plugins)
src/lib/access.ts        → plugin access-control roles (master/sysadmin full, inst-admin scoped; HOD+ none — impersonation admins-only Phase 1)
src/lib/permissions.ts   → ROLES, rank(), canImpersonate() (full chain rule) + vitest coverage
src/lib/session.ts       → getSession() / requireSession(roles[]) for layout guards
src/lib/mail.ts          → SMTP-direct w/ console fallback; src/lib/audit.ts → append-only AuditLog writer
src/app/api/auth/[...all] → Better Auth handler
src/app/api/auth/stop-impersonate → ends caller's impersonation (audited; session-scoped, no admin path)
src/app/api/auth/clear-password-flag → clears must-change flag after rotation (audited)
src/app/change-password/page.tsx + /api/auth/clear-password-flag → forced rotation enforcement via requireSession redirect
src/app/{signin,signup}  → functional (password + TOTP step + verified flow)
scripts/seed.mts          → `npm run db:seed` first System Master (env-driven; dotenv preload)
```

> `/admin` UI + `/api/admin/*` (console, ban/role/create/impersonate-start) **removed 2026-10-01** (owner: predictable privileged path = risk). Capabilities suspended; enforcement code (permissions, access, audit) retained for hardened re-exposure. Admin E2E coverage suspended with the routes.

## Dashboards (built 2026-10-01)

```text
src/app/dashboard/layout.tsx → signed-in shell (role-aware nav, sign-out)
src/app/dashboard/page.tsx   → role → home redirect map
src/app/dashboard/master/page.tsx → platform stats (users/roles, institutions, sessions, 24h audit, newest, audit tail)
src/app/dashboard/school/page.tsx → institution stats + enrolment/fees ComingSoon placeholders
src/app/dashboard/{staff,student,parent}/page.tsx → thin role homes + honest ComingSoon cards
src/app/dashboard/settings/{page,two-factor-setup}.tsx → profile + real TOTP enroll/verify/disable + backup codes
src/components/dashboard.tsx → StatCard, Panel, ComingSoon, TwoFactorNudge
src/components/sign-out-button.tsx + session-aware SiteNavbar (Dashboard vs Sign in)
src/lib/dashboard-stats.ts   → DB aggregations (kept out of components: React Compiler purity rule)
```

- E2E `scripts/e2e-auth.mts` 12/12 green (signup, signin, role, impersonation lifecycle, audit, ban). Must run prod server on `:3000` (matches `BETTER_AUTH_URL` origin); script sends `Origin` like a browser. Test users cleaned up after run.

- Passkeys: **no plugin in better-auth 1.7** — FIDO2-for-privileged deferred; TOTP mandatory interim (enforced at admin console review, not yet in code).
- Root layout reads session (impersonation banner) → all routes dynamic (`ƒ`), no longer static.
- `pg` must stay runtime-required: `serverExternalPackages: ["pg", "@prisma/adapter-pg"]` in `next.config.ts`.
- Master cap: session `create.after` hook caps System Master sessions at 4h + writes privileged `auth.signin` audit.
- E2E `scripts/e2e-auth.mts` 12/12 green (signup, signin, role, impersonation lifecycle, audit, ban). Must run prod server on `:3000` (matches `BETTER_AUTH_URL` origin); script sends `Origin` like a browser. Test users cleaned up after run.
- Provisioning E2E `scripts/e2e-provision.mts` 9/9 green (weak-pw reject, create, flags, rotation, new-password signin).
- Neon free-tier flakiness observed 2026-10-01 (transient ETIMEDOUT bursts); pool tuned (max 5, 60s connect timeout).

## Key configs (wiring)

- `next.config.ts` → `reactCompiler: true`
- `postcss.config.mjs` → `@tailwindcss/postcss` plugin
- `tsconfig.json` → alias `@/*` → `./src/*`, `jsx: react-jsx`
