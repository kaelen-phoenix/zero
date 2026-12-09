# Tasks

## 1. Implementación

- [ ] 1.1 Add `stripNodeWarnings(text)` (pure; removes lines matching /^\(node:\d+\) \[[^\]]+\] \w*Warning:/ and /^\(Use `node --trace-warnings/) in a shared place under src/ (e.g. next to the shell helpers used by verify.ts and runner.ts).
- [ ] 1.2 Apply it in src/line/runner.ts:587 (`r.output` before `.slice(-2000)`) and src/line/verify.ts:205 (before `.slice(-MAX_FEEDBACK)`); also use it for the machineTrouble input only if harmless, otherwise leave as is.
- [ ] 1.3 In src/box/run.ts, add an exported helper that merges --disable-warning=UNDICI-EHPA into an existing NODE_OPTIONS (no duplicates) and make proxyEnv push ["NODE_OPTIONS", merged] with an optional second parameter `existing = process.env.NODE_OPTIONS`; update the comment.
- [ ] 1.4 In vitest.config.ts, before defineConfig, set process.env.NODE_OPTIONS with the same merge (inherited by worker forks and all spawned fake engines); import the helper from src/box/run.js or inline it if importing src from config is unwanted.
- [ ] 1.5 Add tests: proxyEnv (extend test/box.test.ts) for plain, existing, duplicate cases; a unit test for stripNodeWarnings; a verify test using the injectable `run` returning warning + real error and asserting feedback; a runner/setup test where setup output has the warning and the stored error shows the real one; a test that spawns node with NODE_USE_ENV_PROXY=1 asserting no UNDICI-EHPA in stderr.
- [ ] 1.6 Document in docs/agents/box-and-egress.md (NODE_OPTIONS and what is silenced) and docs/agents/production-line.md (warnings stripped from setup/verify messages); add an openspec change under openspec/changes/ and run `npx openspec validate --all`, `npm run typecheck`, `npm test`.
