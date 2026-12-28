# Tasks

## 1. Implementación

- [ ] 1.1 In src/state/store.ts SCHEMA add `CREATE INDEX IF NOT EXISTS jobs_finished ON jobs(finished_at);` next to the jobs indexes and `CREATE INDEX IF NOT EXISTS spans_start ON spans(start);` next to the spans indexes.
- [ ] 1.2 In src/telemetry/metrics.ts replace `new Date(0)` in the APPROVAL_SPAN read with `new Date(from.getTime() - APPROVAL_LOOKBACK_MS)` using a named constant of 30 days with a short comment (the `end` filter stays).
- [ ] 1.3 In test/state.test.ts add EXPLAIN QUERY PLAN tests (via store.db.prepare) for the finishedSince and spansSinceAny SQL asserting the index names, plus a reopen idempotence check.
- [ ] 1.4 In test/townhall.test.ts (or a metrics test) add tests for the approval crossing the period start and for the 30-day cutoff.
- [ ] 1.5 Document the indexes and the 30-day approval lookback in the matching area file under docs/agents/ (core.md for the store, reports.md for metrics); add an OpenSpec change under openspec/changes/ and run npx openspec validate --all, npm run typecheck and npm test.
