# AGENTS.md

## 🧠 Brain first (mandatory)

1. Read `brain/index.md` (Obsidian MOC) + the linked topic notes relevant to the task BEFORE acting.
2. After the task, update affected `brain/*.md` notes and append `brain/session-log.md` (newest on top).
3. Keep this file and `brain/` in sync if commands/structure/conventions change.

Stock `create-next-app` repo — Next.js 16.3.8, React 19, Tailwind CSS v4, TypeScript, App Router under `src/`. Full mind-map in `brain/`.

## Commands

- Dev: `npm run dev` (http://localhost:3000)
- Build: `npm run build` / Serve prod: `npm run start`
- Lint: `npm run lint` (flat `eslint.config.mjs`, `eslint-config-next` core-web-vitals + typescript)
- Typecheck: `npx tsc --noEmit` (no `typecheck` script defined)
- DB: `npx prisma validate` · `npx prisma generate` (after schema edits) · `npx prisma migrate dev` (live Neon; uses `DIRECT_URL`)
- CI runs on push/PR (`.github/workflows/ci.yml`): tsc → lint → build → `npm audit --audit-level=high` + SBOM artifact.
- Tests: `npm test` (vitest, `src/**/*.test.ts`). E2E: `npx tsx scripts/e2e-auth.mts` against prod server on `:3000` (origin must match `BETTER_AUTH_URL`).
- Seed first admin: `SEED_ADMIN_EMAIL=… SEED_ADMIN_PASSWORD=… npm run db:seed`.

Use npm (`package-lock.json` present). Don't edit `next-env.d.ts` (generated, gitignored).

## Structure

- `src/app/layout.tsx` — root layout (Geist fonts, `h-full`/`min-h-full flex flex-col` shell)
- `src/app/page.tsx` — landing site; `/signin` + `/signup` functional auth (password + TOTP step)
- Routes: `/platform` `/institutions` `/pricing` `/safety` `/about` `/security` (all dynamic — root layout reads session; share `page-hero.tsx`)
- App: `/dashboard` (role router) → `/dashboard/{master,school,teaching,student,parent,settings}`; `/api/auth/[...all]` + session-scoped auth routes (no `/admin` surface by owner decision)
- `src/components/` — shared `site-navbar.tsx` (Sign in → `/signin`), `site-footer.tsx`
- `public/` — static assets (`next.svg`, `vercel.svg` referenced via `next/image`)
- `src/lib/db.ts` — Prisma singleton (`db`); import client only from `@/generated/prisma/client` in server code
- `prisma/schema.prisma` — no models yet; `prisma7.config.ts` keeps its filename (CLI-generated)
- Path alias: `@/*` → `./src/*` (`tsconfig.json`)

## Conventions / gotchas

- App Router only; no `pages/`, no `src/components/` yet. New routes = folders under `src/app/` with `page.tsx`.
- Tailwind v4: CSS-first config (`@import "tailwindcss"` + `@theme inline` in `globals.css`). No `tailwind.config.js`; PostCSS plugin is `@tailwindcss/postcss`.
- `next.config.ts` has `reactCompiler: true` — follow React Compiler rules (no conditional/mutated hooks, memoization is automatic, don't add manual `useMemo` just for memoization).
- Dark mode uses `prefers-color-scheme` + `dark:` variants with CSS vars `--background`/`--foreground`.
- Prisma 7 requires a driver adapter: `new PrismaClient({ adapter })` — bare `new PrismaClient()` fails typecheck. Never edit `src/generated/**` (regenerate instead).

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
