# Proposal

## Why

Before this change, zero accepted a specification where a requirement or a scenario had a blank name, and it turned that into an empty heading in the OpenSpec change. Now the automatic check of the specification (which uses no model) rejects it and says which requirement or scenario has no name. That way the spec station has to fix it before the work continues. The same check applies to progress records that come from other machines in a distributed factory, so those records are rejected too. Specifications marked as not feasible still don't need requirements, so nothing changes for them.

## What Changes

- Reject blank requirement and scenario names in specProblems
- Supuesto: The proposal says adoptionSpec is never checked by specProblems in a test. That is outdated: test/adopt-pr.test.ts:115 already asserts `specProblems(job.spec)` is [] for the adopted job's spec. So this spec does not export or move adoptionSpec. That existing test covers the new rules for it.
- Supuesto: The proposal names `parseProgress` (src/coord/progress.ts:142). The function is actually `readProgress`. Its tests live in test/coord-resume.test.ts, not test/coord-progress.test.ts.
- Supuesto: A name made only of whitespace counts as empty, the same as the existing when/then and task checks (`.trim()`).
- Supuesto: Infeasible specs stay exempt, because specProblems returns early for them, as it does for every other rule.
- Supuesto: Making the check stricter means a progress record from another machine whose spec has a blank name now reads as none, and that job starts over from scratch. This is intended, because such a spec would not pass the spec station today.
- Supuesto: Message wording follows the proposal exactly: `requirement N has an empty name` and `requirement "<name>" scenario N has an empty name`. N is 1-based, matching the existing `task N` and `stage N` messages.

## Capabilities

### New Capabilities

### Modified Capabilities
- `production-line`: Reject blank requirement and scenario names in specProblems

## Impact

Generado por zero para el trabajo c6ca98e0.
