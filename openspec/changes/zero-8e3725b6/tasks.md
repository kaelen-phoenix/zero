# Tasks

## 1. Implementación

- [ ] 1.1 Create test/answer.test.ts importing answerJob/approveJob from src/line/answer.js and testFactory, requestWork-style job creation and askOwner (src/line/finish.ts) as in test/coord-actions.test.ts and test/runner.test.ts; call cleanup() as other tests do.
- [ ] 1.2 Add a helper that creates a job in a test factory, optionally sets branch/source via ctx.store.updateJob, and puts it in waiting with askOwner for a given kind and data.
- [ ] 1.3 Write approve tests for spec-ready, before-integrate, integration-blocked (status queued, question null, approvals).
- [ ] 1.4 Write accumulation tests: protected-path twice, budget-exceeded twice, egress-suspicious max.
- [ ] 1.5 Write reject tests: integration-blocked with and without branch, night-shift source with branch, non-qualifying kind, expired wording.
- [ ] 1.6 Write error tests for non-waiting jobs via answerJob and approveJob.
- [ ] 1.7 Run npm test -- test/answer.test.ts and npm run typecheck; do not touch src/.
