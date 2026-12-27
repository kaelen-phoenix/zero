# Tasks

## 1. Implementación

- [ ] 1.1 Create src/state/kv.ts with readKvJson<T>(store: Pick<Store,'getKv'>, key): T | undefined (try/catch, falsy raw => undefined).
- [ ] 1.2 Replace the local readJson in src/package-auto-update.ts, src/line/unjam.ts, src/line/performance.ts and src/line/research.ts with readKvJson (research keeps its unknown/cast usage via readKvJson<unknown>).
- [ ] 1.3 Add and export readMergeState(store, jobId) in src/line/automerge.ts and use it at every JSON.parse of mergeKey there (watchedJobs ~304, elsewhere ~404, pollMerges ~1132, ~1198, ~1268, and raw reads at ~592/1117), using `?? {}` where the old code defaulted to {}.
- [ ] 1.4 Use readMergeState in src/line/train.ts, src/line/discard.ts, src/panel/server.ts, src/intake/comments.ts, src/self-update.ts and src/app.ts where mergeKey is parsed; keep places that spread the state when writing it back working with undefined.
- [ ] 1.5 Add test/kv.test.ts: helper (missing, valid, corrupt), readMergeState, and a pollMerges test with one corrupt merge state and another PR still processed (reuse fakes from test/automerge*.test.ts).
- [ ] 1.6 Add a line on the shared reader to the relevant area in docs/agents/core.md or production-line.md; add an openspec change under openspec/changes/; run typecheck, tests and openspec validate.
