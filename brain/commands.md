---
tags: [brain, commands]
---

# Commands

Part of [[index|🧠 Brain]] · See also [[tech-stack]], [[conventions]]

- Dev: `npm run dev` → http://localhost:3000
- Build: `npm run build` · Prod serve: `npm run start`
- Lint: `npm run lint` (= bare `eslint`; flat `eslint.config.mjs`)
- Typecheck: `npx tsc --noEmit` (no script defined — don't expect `npm run typecheck`)
- Tests: **none** — no runner yet. Verify via `build` + `lint` + `tsc`.
- CI (`.github/workflows/ci.yml`, push/PR): install → tsc → lint → build → `npm audit --audit-level=high` + CycloneDX SBOM artifact. No GitHub remote wired yet.
- DB: `npx prisma validate` (schema check) · `npx prisma generate` (after schema edits) · `npx prisma migrate dev` (live Neon connected; runs against `DIRECT_URL`) · `npx prisma studio`

> If scripts change, update this note + [[../AGENTS]] `AGENTS.md` in the same task.
