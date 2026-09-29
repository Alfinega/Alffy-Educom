---
tags: [brain, stack]
---

# Tech Stack

Part of [[index|🧠 Brain]] · See also [[architecture]], [[commands]], [[conventions]]

| Piece | Version / detail | Source |
|---|---|---|
| Next.js | `16.3.8` | `package.json` |
| React / React DOM | `19.2.8` | `package.json` |
| Tailwind CSS | `^4` + `@tailwindcss/postcss ^4` (CSS-first, no `tailwind.config.js`) | `package.json`, `postcss.config.mjs`, `src/app/globals.css` |
| TypeScript | `^5` (`target ES2017`, `strict`, `bundler` resolution) | `tsconfig.json` |
| Fonts | `next/font/google` — Geist + Geist Mono | `src/app/layout.tsx` |
| Lint | `eslint ^9` + `eslint-config-next 16.3.8` (flat config) | `eslint.config.mjs` |
| React Compiler | enabled (`reactCompiler: true`) | `next.config.ts` |
| 3D | `babylonjs ^9.28.0` (legacy UMD bundle; ships own types) | `package.json` |
| ORM | **Prisma 7.10.0** pinned (CLI + client; `latest` RC rejected) — see [[spec-techstack]] | `package.json`, `prisma/` |
| PG driver | `@prisma/adapter-pg` + `pg` (standard wire protocol, no vendor lock) | `src/lib/db.ts` |
| Env | `dotenv` (dev, for `prisma7.config.ts`) | `package.json` |
| Auth | **Better Auth 1.7.7** (email/password 12+, email OTP 6-digit/5-min, TOTP, admin incl. ban/impersonate, HIBP screening) | `src/lib/auth.ts` |
| Mail | **Nodemailer SMTP-direct**, console fallback when unconfigured | `src/lib/mail.ts` |
| Tests | **Vitest 5** (`npm test`, `src/**/*.test.ts`) + tsx + @better-auth/cli | `vitest.config.ts` |
| Node types | `@types/node ^24` (bumped from 20 — vitest peer requirement; runtime is v24) | `package.json` |
| Package manager | **npm** (`package-lock.json` present) | root |

Generated / ignored: `.next/`, `out/`, `build/`, `next-env.d.ts`, `*.tsbuildinfo`, `src/generated/prisma` (see `.gitignore`).
Live DB: **Neon PG 17.11 connected** — `DATABASE_URL` pooled (runtime) + `DIRECT_URL` unpooled (migrations). First migration `auth-foundation` applied.
