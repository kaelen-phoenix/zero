# Tasks

## 1. Implementación

- [x] 1.1 Create the OpenSpec change openspec/changes/zero-c6ca98e0/ (proposal.md, tasks.md, specs/production-line/spec.md with ADDED requirements matching this spec) and make sure `npx openspec validate --all` passes.
- [x] 1.2 In src/line/spec.ts specProblems, inside the feasible branch, iterate requirements with their index: push `requirement ${i + 1} has an empty name` when `!r.name.trim()`, and for each scenario with its index push `requirement "${r.name}" scenario ${j + 1} has an empty name` when `!s.name.trim()`. Keep existing messages and order otherwise unchanged.
- [x] 1.3 In test/line-parts.test.ts describe('spec station output'), add an `it` that uses validSpec() overrides to check the exact messages for a blank requirement name and a blank scenario name (second scenario), that validSpec() still yields [] and that an infeasible spec with a blank requirement name yields [].
- [x] 1.4 In test/coord-resume.test.ts, next to 'takes a sound record and drops anything off', add assertions (or a new `it`) that readProgress returns undefined for record({ spec: validSpec({ requirements: [{ name: "", ... }] }) }) and for a spec with a blank scenario name, while record() is still accepted.
- [x] 1.5 Add one sentence to the `specProblems` part of the src/line/ bullet in docs/agents/production-line.md saying it also rejects a feasible spec's requirements and scenarios with a blank name, which also makes readProgress refuse progress records that carry them.
- [x] 1.6 Run npm run typecheck and npm test (including test/adopt-pr.test.ts, which already asserts specProblems(adoptionSpec) is empty).
