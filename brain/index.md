---
tags: [moc, brain, index]
---

# 🧠 Brain — Alffy-Educom

> **FIRST PRIORITY:** read this file + linked notes before any task. Update them after any task.

## Map

- [[project-overview]] — what this project is + current state
- [[architecture]] — App Router structure, entrypoints, data flow
- [[tech-stack]] — exact versions + config files
- [[commands]] — dev / build / lint / typecheck commands
- [[conventions]] — quirks, constraints, gotchas
- [[roadmap]] — build order + phase details (owner-confirmed)
- [[spec-vision]] — spec §1: vision, 3B+ scale, scope, ownership
- [[spec-roles]] — spec §3: 8-level hierarchy, RBAC/ABAC, permission matrix
- [[spec-features]] — spec §4: 35+ modules in 10 categories
- [[spec-security]] — spec §5–6 + §12.3: auth/MFA, kill switches, failsafe, child safety
- [[spec-marketplace]] — spec §7 + §12.2: money movement, wallet invariant, compliance gates
- [[spec-scale-data]] — spec §8–9 + §11: scale design, entities, quality gates
- [[spec-roadmap]] — spec §10 + §12: 6 phases, policies, platform decisions
- [[security-impersonation]] — owner-added impersonation design (NOT in spec)
- [[security-standards]] — global standards gap analysis + beyond-compliance upgrades
- [[spec-techstack]] — owner-selected stack (locked vs deferred)
- [[session-log]] — running decisions + change history

## Quick orientation

Alffy Educom (by Alffy Alfinega) — online international education management system. Landing site shipped (`/`, `/signin` placeholder); Prisma 7.10 on live Neon PG 17.11, schema still model-less. No tests, no CI. Scope in `brain/spec-*.md`; stack in [[spec-techstack]]; order in [[roadmap]].

## Protocol

1. Read [[project-overview]] + relevant topic note before acting.
2. Do the work.
3. Update affected brain notes + append [[session-log]].
4. Keep [[../AGENTS]] `AGENTS.md` in sync if commands/structure change.
