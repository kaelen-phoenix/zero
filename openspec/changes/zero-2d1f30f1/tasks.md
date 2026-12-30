# Tasks

## 1. Etapa 1: Renumerar migraciones duplicadas en el resolvedor de conflictos

- [ ] 1.1 Add src/line/migrations.ts with detection, next free version, timestamp variant and add/add handling, plus test/migrations.test.ts with real git temp repos.
- [ ] 1.2 Wire it into the refresh-merge flow in src/line/runner.ts with its span and no attempt spent; add the mixed-conflict test.
- [ ] 1.3 Document it in docs/agents/production-line.md and create openspec/changes/zero-2d1f30f1 with this capability's requirements.

## 2. Etapa 2: Permisos permanentes por línea (protectedApprovals)

- [ ] 2.1 Add protectedApprovals to the line schema in src/config.ts and the Omit list in src/init.ts, with schema tests.
- [ ] 2.2 Apply the approvals in the verify call in runner.ts and record them in the span and the job's townhall report.
- [ ] 2.3 Add the terminal-only command to edit it and a test that no MCP tool exposes it nor the chat answer path changes it.
- [ ] 2.4 Document in docs/agents/production-line.md and core.md and extend the OpenSpec change.

## 3. Etapa 3: Aviso y recordatorio de permisos pendientes

- [ ] 3.1 Add the notice and the 12-hour one-time reminder pass in src/daemon.ts with an injected clock, stored so it does not repeat.
- [ ] 3.2 Show pending questions with expiry in formatStatus (read by the chat) and send the notification through the existing issue-comment channel.
- [ ] 3.3 Tests for before, at and after 12 hours, short timeouts, answered questions and no repeat.
- [ ] 3.4 Document in docs/agents/daemon.md and panel.md, finish the OpenSpec change, run validate, typecheck and tests.
