# Tasks

## 1. Implementación

- [x] 1.1 In vitest.config.ts add `silent: "passed-only"` to the `test` block, with an English comment explaining why: verify keeps only the tail of the output, and the logs of passing tests pushed the names of failed tests out of it. Do not add an `onConsoleLog` filter and keep the other options unchanged.
- [x] 1.2 Add a new test file (for example test/test-output.test.ts) without changing existing tests. It asserts that `config.test.silent` is `"passed-only"`. It also writes a fixture with one passing and one failing test, each logging a distinct marker, into a temp directory outside the repository, then runs `process.execPath <repo>/node_modules/vitest/vitest.mjs run --root <tmp> --globals --silent=<config value> --reporter=default` and checks the output and exit code as in the scenario. The fixture must not import from `vitest` (globals), and the temp directory is removed afterwards.
- [x] 1.3 In docs/agents/core.md extend the `vitest.config.ts` bullet: console output is shown only for failing tests (`silent: "passed-only"`), and why.
- [x] 1.4 Run `npm run typecheck`, `npm test` and `npx openspec validate --all` and confirm they pass.
- [x] 1.5 Add test/failed-names.ts, a reporter appended to `configDefaults.reporters`, so the failed names end stdout even when the stderr report is read earlier.
