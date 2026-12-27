# Tasks

## 1. Implementación

- [x] 1.1 Create the OpenSpec change under openspec/changes/ for this behaviour (proposal, tasks, spec delta) and run `npx openspec validate --all`.
- [x] 1.2 In src/line/integrate.ts add optional `pushed?: string` to IntegrateOptions["existing"] and make the guard in updatePullRequest accept the remote sha equal to existing.head or existing.pushed; keep the message and the non-forced push.
- [x] 1.3 In src/line/runner.ts (~line 314) pass `pushed: store.getKv(pushedKey(jobId))` inside `existing` (import pushedKey from ../coord/progress.js), only when defined.
- [x] 1.4 Add a test for the guard in test/ (integrate directly with a bare remote): moved branch is refused with the usual message, head and pushed shas are accepted.
- [x] 1.5 Add a test in test/coord-progress.test.ts reusing its helpers: refresh a delivered PR job with pushProgress and memoryCoord, assert delivered and the merge of the base on the remote branch.
- [x] 1.6 Document it in docs/agents/auto-merge.md (and a line in docs/agents/distributed.md); keep wording rules (la persona responsable).
