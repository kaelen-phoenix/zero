# Tasks

## 1. Implementación

- [ ] 1.1 Create openspec/changes/<job-id>/proposal.md and tasks.md (plus a spec delta under the distributed/production-line capability if the repo's changes carry one) describing the behaviour; run `npx openspec validate --all`.
- [ ] 1.2 In src/line/finish.ts finalizeJob, build the `blocker` post only when `outcome === 'failed' && !endedElsewhere({ status: 'failed', reason: opts.reason })`; leave the `gaveUp` blocker and the `run` post as they are.
- [ ] 1.3 In src/line/scout.ts scoutDigest, filter `endedElsewhere(j)` out of the `failed` list (import it from ./finish.js; check for no import cycle).
- [ ] 1.4 In src/line/unjam.ts collectJams, skip the `failed-job` jam when `endedElsewhere(j)` (import from ./finish.js); keep the waiting-job and other branches unchanged.
- [ ] 1.5 Add tests in test/coord-runner.test.ts (no blocker for a copy ended elsewhere via queuePass or finalizeJob; blocker for a local failure), test/scout.test.ts (digest) and test/unjam.test.ts (collectJams).
- [ ] 1.6 Document the rule in docs/agents/distributed.md next to the `endedElsewhere` sentence (townhall blocker, scout digest and unjam skip it); do not edit AGENTS.md.
