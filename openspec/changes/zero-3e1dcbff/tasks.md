# Tasks

## 1. Etapa 1: Config aliases and migration of the factory file

- [x] 1.1 Add legacy-key normalizer in src/config.ts used by parseFactory and editFactory
- [x] 1.2 Rename schema/types/helpers (initiative, window, usdPerInitiative) in config.ts and update every src/ reader of those keys, with identifiers like initiativeHold and decideInitiative
- [x] 1.3 Update template/setup text and config tests; add alias and edit-migration tests

## 2. Etapa 2: State, source kind and coordination compatibility

- [x] 2.1 Rename source kind and decidedBy to `initiative` in store.ts and consumers (app.ts, priority.ts, reverts.ts, intake, briefing source checks, span attribute zero.initiative)
- [x] 2.2 Add idempotent store migration for jobs.source, proposals.decided_by and old kv keys
- [x] 2.3 Coordination wire: write legacy kind, accept both, keep sourceKey identical; tests for mixed versions

## 3. Etapa 3: Visible texts and remaining identifiers

- [x] 3.1 Replace Spanish/English texts in CLI, status, briefing, reports, panel, MCP descriptions, proposal issue label/bodies, agents/*.md
- [x] 3.2 Rename leftover identifiers (NightShiftReport, scout/unjam/research/packages variables and messages, usdPerNight messages)
- [x] 3.3 Update tests that assert texts; rename test/night-shift*.test.ts

## 4. Etapa 4: Docs, site, OpenSpec and final scan

- [x] 4.1 Rename docs/agents/night-shift.md to initiative.md and fix AGENTS.md and cross-links, ADRs, review doc
- [x] 4.2 Update README.md and README.es.md identically, site/index.html and site/main.js
- [x] 4.3 Add OpenSpec change for the rename; add repo-scan test for leftover old terms; run typecheck, tests, build and openspec validate
