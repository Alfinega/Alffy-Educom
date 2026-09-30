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
public/*              → served statically, referenced via `next/image`
```

- App Router only. New route = new folder under `src/app/` with `page.tsx`.
- No `pages/` dir, no API routes, no middleware, no `loading.tsx` / `error.tsx` yet.
- `layout.tsx:20` — `RootLayout({ children }: LayoutProps<"/">)` wraps all routes.

## Data flow

None yet — static server component page. No fetching, no state, no server actions.

## Key configs (wiring)

- `next.config.ts` → `reactCompiler: true`
- `postcss.config.mjs` → `@tailwindcss/postcss` plugin
- `tsconfig.json` → alias `@/*` → `./src/*`, `jsx: react-jsx`
