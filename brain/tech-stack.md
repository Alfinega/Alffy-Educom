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
| Package manager | **npm** (`package-lock.json` present) | root |

Generated / ignored: `.next/`, `out/`, `build/`, `next-env.d.ts`, `*.tsbuildinfo` (see `.gitignore`).
