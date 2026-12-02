# Tasks

## 1. Implementación

- [x] 1.1 Open the OpenSpec change openspec/changes/zero-f1f0bd17 (proposal.md, tasks.md, specs/night-shift/spec.md) with the requirements above, written like the existing night-shift changes, and check it with `npx openspec validate --all`.
- [x] 1.2 In src/line/unjam.ts, extend the Jam `checks` entries with an optional `base?: { branch: string; outcome: "passes" | "fails" | "running" }`, and extend `checkBlock` to add one line `on the base branch <branch>: <outcome>` after the check's header/log when it is present.
- [x] 1.3 Add an exported `BaseChecksCache` type (Map<string, Promise<Check[] | undefined>>, key `${repository}\n${base}`) and an optional 5th parameter of `withCheckLogs` (default new Map()). When the pull request has at least one failed check, read `api.checks(head.base ?? line.baseBranch)` once through the cache. On error, log.warn('unjam could not read the checks of the base branch', {line, repository, base, error}) and resolve to undefined. Then classify each failed check by name as the requirement says (ignore runs marked `cancelled` or `billing`). Update the doc comment of withCheckLogs.
- [x] 1.4 Create one BaseChecksCache per pass in `unjamPass` and `urgentUnjamPass`, next to `logs`, and pass it to `withCheckLogs`.
- [x] 1.5 In test/unjam.test.ts 'failed checks' logs', make the fake MergeApi's checks distinguish the head shas from the base branch (configurable base result, a call counter for the base, and an option to throw). Add tests for: passes on the base, fails on the base, running on the base, absent on the base, the base query failing (log kept, no base line), and one base read for three pull requests. Keep the existing tests passing.
- [x] 1.6 Document in docs/agents/night-shift.md, in the `withCheckLogs` sentence, that it also adds each failed check's outcome at the base branch's tip (passes/fails/running) through `MergeApi.checks`, read once per repository and base branch in the pass, and that a failed read only logs a warning.
- [x] 1.7 Run `npm run typecheck`, `npm test` and `npx openspec validate --all`.
