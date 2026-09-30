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
- No test runner, no CI workflows. Don't add one unasked; verify via `build` + `lint` + `tsc`.

Use npm (`package-lock.json` present). Don't edit `next-env.d.ts` (generated, gitignored).

## Structure

- `src/app/layout.tsx` — root layout (Geist fonts, `h-full`/`min-h-full flex flex-col` shell)
- `src/app/page.tsx` — home page; `src/app/globals.css` — Tailwind entry
- `public/` — static assets (`next.svg`, `vercel.svg` referenced via `next/image`)
- Path alias: `@/*` → `./src/*` (`tsconfig.json`)

## Conventions / gotchas

- App Router only; no `pages/`, no `src/components/` yet. New routes = folders under `src/app/` with `page.tsx`.
- Tailwind v4: CSS-first config (`@import "tailwindcss"` + `@theme inline` in `globals.css`). No `tailwind.config.js`; PostCSS plugin is `@tailwindcss/postcss`.
- `next.config.ts` has `reactCompiler: true` — follow React Compiler rules (no conditional/mutated hooks, memoization is automatic, don't add manual `useMemo` just for memoization).
- Dark mode uses `prefers-color-scheme` + `dark:` variants with CSS vars `--background`/`--foreground`.
