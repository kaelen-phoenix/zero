# Tasks

## 1. Implementación

- [ ] 1.1 In src/box/executor.ts shell(), change output from `${r.stdout}${r.stderr}` to `${r.stderr}${r.stdout}` with a short English comment explaining that the tail is what verify keeps.
- [ ] 1.2 Add test/box-verify-output.test.ts: mock ../src/box/run.js runInBox (pattern in test/box-timeout.test.ts) to return code 1, 20000 chars of stderr and a vitest-like summary on stdout; build the executor with createBoxExecutor and a fake gate; call verifyChange (copy via the helper pattern in test/line-parts.test.ts: copyOf/gitRepo/Tracer on Store(':memory:')) with `run` delegating to box.shell and assert the feedback contains the summary; also a direct shell() order assertion.
- [ ] 1.3 Document the behaviour in docs/agents/box-and-egress.md (executor.ts bullet in src/box/ description).
- [ ] 1.4 Run npm run typecheck, npm test, npx openspec validate --all.
