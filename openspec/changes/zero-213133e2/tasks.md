# Tasks

## 1. Implementación

- [ ] 1.1 Create the OpenSpec change openspec/changes/zero-213133e2/ (proposal.md, tasks.md, specs/production-line/spec.md) with an ADDED requirement for the two review bullets, following earlier deltas such as openspec/changes/zero-621ecbc8.
- [ ] 1.2 Edit agents/review.md: after the bullet that begins 'Use `high` or `critical` only for real defects', add a silent-failures bullet in English. It says that every catch or fallback the change touches must log, rethrow, or carry a comment that justifies swallowing the error. A fallback that changes the result without a trace is at least `medium`, and `high` when it hides a requirement's failure. What the repository declares best effort (townhall, log) is not reported while it still logs.
- [ ] 1.3 Edit agents/review.md: add a test-gaps bullet in English. For every requirement or scenario in the job's specification, check that at least one test would fail if the change were removed. If none would, report it and cite the scenario. Keep both bullets short so the file grows by about 4 lines and keeps its tone.
- [ ] 1.4 Add a test in test/agents.test.ts (e.g. 'review busca fallas silenciosas y huecos de tests'). It finds the line with "catch" and checks "fallback", "log", "rethrow", "comment", "`medium`", "`high`" and "best effort". It finds the line with "scenario" and checks "requirement", "specification", "would fail" and "cite". It also checks that the file has at most 18 lines.
- [ ] 1.5 Add one sentence to docs/agents/production-line.md that says the review station checks silent failures and per-scenario test gaps.
- [ ] 1.6 Run npm run typecheck, npm test and npx openspec validate --all.
