---
tags: [brain, log]
---

# Session Log

Part of [[index|🧠 Brain]] — append one entry per task (newest on top).

## 2026-10-01 — Approved install scripts

- `npm install-scripts approve babylonjs` + `npm rebuild babylonjs` — postinstall ran clean. Only blocked script was `babylonjs@9.28.0`; `allowScripts` in `package.json` now covers it. Nothing else was pending.

## 2026-10-01 — Installed babylonjs

- `npm install babylonjs` → `babylonjs ^9.28.0` in `dependencies`. `npx tsc --noEmit` passes.
- Note: npm blocked the package's `postinstall` script (`allowScripts`); install still succeeded. Approve via `npm install-scripts approve babylonjs` only if a feature needs it.
- Updated [[tech-stack]], [[conventions]] (client-only `"use client"` + canvas-ref rule), [[index]].

## 2026-10-01 — Brain created

- Created `brain/` (index, project-overview, architecture, tech-stack, commands, conventions, session-log).
- Set brain-first protocol in `AGENTS.md`. No code changes; repo still stock CNA scaffold.
