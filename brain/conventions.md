---
tags: [brain, conventions]
---

# Conventions & Gotchas

Part of [[index|🧠 Brain]] · See also [[architecture]], [[tech-stack]]

- App Router only — never add `pages/`. Routes = folders with `page.tsx` under `src/app/`.
- Tailwind v4 CSS-first: theme via `@theme inline` in `src/app/globals.css`. No `tailwind.config.js`.
- React Compiler is ON (`next.config.ts`) — no conditional hooks, no mutated props/state, no manual `useMemo` purely for memoization.
- Dark mode = `prefers-color-scheme` + `dark:` variants on `--background` / `--foreground` vars.
- Marketing site supports light/dark; **dashboard shell is dark-only by design** (IISCC-inspired: sidebar + topbar, violet accent, icon-chip stat cards in `components/dashboard.tsx`).
- Import alias `@/*` → `./src/*`.
- Never hand-edit generated files: `next-env.d.ts`, `.next/**`, `out/**`, `build/**`, `src/generated/**`.
- Keep `prisma7.config.ts` filename as generated (CLI references it). Import the client only from `@/generated/prisma/client` (server code — never from client components); query via `db` in `src/lib/db.ts`.
- Babylon.js (`babylonjs` package) is client-only — init Engine/Scene inside a `"use client"` component with `useEffect` + `<canvas>` ref; never instantiate at module top-level or in a server component.
