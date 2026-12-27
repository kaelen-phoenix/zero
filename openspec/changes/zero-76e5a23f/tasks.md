# Tasks

## 1. Implementación

- [ ] 1.1 Run `npx vitest run test/egress.test.ts test/box*.test.ts` plus metrics and store tests on the current tree first (and on main) to get a baseline; write down which tests fail, in which files, and why before changing code.
- [ ] 1.2 In src/state/store.ts add `count INTEGER NOT NULL DEFAULT 1` and `last_at TEXT` to the egress CREATE TABLE and to `migrate()` (PRAGMA table_info(egress), ALTER TABLE ADD COLUMN), plus an index for the merge lookup (host, port, rule, allowed, job_id, at).
- [ ] 1.3 Extend EgressRow with `count` and `lastAt`; make toEgress map them (default 1 and `at`); keep EgressEventSchema unchanged.
- [ ] 1.4 Rewrite Store.insertEgress: for refusals without job, inside a transaction, look up a row with same host, port, rule, allowed=0, job_id NULL and same `substr(at,1,10)`; if found, UPDATE count = count + 1, bytes, last_at = max(last_at, at) and skip events whose id was already seen; otherwise INSERT with count 1. Return the number of new events. Keep INSERT OR IGNORE semantics for the rest.
- [ ] 1.5 Add SQL aggregate methods to Store (e.g. egressTotals(filter), egressSites(filter) with GROUP BY host, port using SUM(count), and per-site jobs/stations lists, last refusal rule/reason) and `suspiciousEgress(job, afterSeq)` returning one row per host:port; keep listEgress with the same filters.
- [ ] 1.6 Rewrite summarizeEgress in src/telemetry/metrics.ts on those methods (same EgressSummary shape, ordering and isNew logic); change egressStop in src/line/runner.ts to use the filtered suspicious query.
- [ ] 1.7 Check other users of egress rows (src/app.ts lines ~2192 and ~2362, src/line/answer.ts, src/box/network.ts, panel and MCP code) and make them sum `count` where they counted rows.
- [ ] 1.8 Add tests in test/egress.test.ts: burst of 1000 refusals, job and allowed rows stay separate, different day/host/rule, duplicate id, totals equal to the old values, summarizeEgress does not call listEgress, old-schema database migration, suspicious check by seq.
- [ ] 1.9 Run typecheck, the egress/box/metrics/store tests and then the full `npm test`; fix regressions; document the `count` semantics in docs/agents/box-and-egress.md (and add the stage to the openspec change only if it is not already on the branch).
