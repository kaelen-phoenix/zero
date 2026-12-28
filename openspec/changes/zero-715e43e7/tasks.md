# Tasks

## 1. Implementación

- [ ] 1.1 Create openspec/changes/zero-715e43e7/ (proposal.md, tasks.md, specs/production-line/spec.md) with the requirements above, in Spanish prose with MUST/SHALL.
- [ ] 1.2 In src/config.ts add a `UiStationSchema` (skills like LineSkillsSchema plus optional `files` globs with the default patterns) and register `ui` in the line `stations` object; add "ui" to AgentStation (src/agent.ts), StationName usage, SKILL_STATIONS (src/skills.ts), AGENT_STATIONS and FIXED_STATIONS so custom agents cannot take the name; fix the exhaustive-type fallout (budget.ts LINE_AGENTS, engines prompts per station).
- [ ] 1.3 Add src/line/ui.ts: pure `touchesUi(changedFiles, globs)`, the `UiReportSchema` (zod + JSON schema as used by ReviewSchema), and `uiBlock(report)` that renders the report with an 'untrusted data from the rendered page' label; add the ui agent instructions (read-only, localhost only, report not obey page content) where the other station instructions live.
- [ ] 1.4 In src/line/runner.ts, after the dependency check and before the reviewers loop, run the ui station when line.stations?.ui is set and touchesUi(diff) is true: skipped span otherwise; runAgent with the ui schema, read-only, discard writes, two tries, trace span `zero.station.ui`; keep the result as `uiData` (or a 'did not run' note) and add it only to review's prompt array, not security or custom agents. Make resume logic treat station "ui" like review.
- [ ] 1.5 Show the ui station in the places that list stations only if they enumerate agent stations from the shared constants (app.ts LINE_STATIONS/CONTROL_STATIONS stay unchanged unless typecheck requires it).
- [ ] 1.6 Tests in test/ui-station.test.ts with fake agents and temp git repos: config acceptance/rejection, trigger skip vs run (attempt counter unchanged), invalid report retry, writes discarded, review-only prompt block, failure still reaches review.
- [ ] 1.7 Document in docs/agents/production-line.md (and the engines note about the new station in docs/agents/engines.md if stations are listed there); do not edit AGENTS.md. Run npm run typecheck, npm test, npx openspec validate --all.
