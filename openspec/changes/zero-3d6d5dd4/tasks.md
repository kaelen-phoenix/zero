# Tasks

## 1. Implementación

- [ ] 1.1 Work on this job's branch, which already starts from current main. Do not run git merge, commit, push or change branches. The source of the change is commit f8c50e6 (origin/zero/38b788e2): read it with `git diff HEAD...f8c50e6 -- src docs test/claude-denials.test.ts`. If that commit is not reachable, the requirements and the tasks below are enough. Never copy whole files from it over main's, because its src/agent.ts, src/engines/types.ts, src/line/runner.ts and docs/agents/engines.md are older than main's.
- [ ] 1.2 src/engines/types.ts: add the optional `denied?: { tool: string; input: string }[]` to EngineResult with a vendor-neutral comment, keeping `outdated`.
- [ ] 1.3 src/engines/claude.ts: import `redact` from ../secrets.js, add DENIED_INPUT_CHARS = 200 and a private helper that reads `permission_denials` defensively (undefined unless it is a non-empty array), redacts before trimming and maps to { tool, input }. Spread `denied` into both return objects of claudeResult only when defined.
- [ ] 1.4 src/agent.ts: add `denied?` to AgentRun next to `outdated`, and export `deniedTools(denied): string[]` (distinct names in order of first appearance). Copy a non-empty result.denied into run and add `zero.engine.denied.count` and `zero.engine.denied.tools` in span.end, keeping `outdated` and `zero.engine.outdated`.
- [ ] 1.5 src/line/runner.ts: import `deniedTools` as a value from ../agent.js, keeping the other names as types. In buildLoop declare an attempt-scoped `let buildDenied: string[] = []`, set it from `deniedTools(run.denied)` right after the zero.station.build span returns, and make `failAttempt` append `\n\nSe te negaron estas herramientas: X, Y.` when it is non-empty, using that same text for the stored feedback and the span's error.message. Leave engineOut and the ui, mutation and other steps of main untouched.
- [ ] 1.6 Add test/claude-denials.test.ts as in f8c50e6 (claudeResult, agent span and build retry feedback cases), plus one case where a stubbed result carries both `outdated` and `denied`.
- [ ] 1.7 docs/agents/engines.md: add the branch's 'Denied tools' bullet right after the src/budget.ts bullet, keeping main's current text everywhere else. No README change is needed.
- [ ] 1.8 Leave test/initiative-compat.test.ts, test/initiative-scan.test.ts and test/state.test.ts exactly as they are on main: they already have the wanted version.
- [ ] 1.9 Check that no conflict markers are left in the changed files, and run `npm run typecheck`, `npm test`, `npm run build` and `npx openspec validate --all`.
