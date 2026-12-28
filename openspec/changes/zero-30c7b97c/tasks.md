# Tasks

## 1. Implementación

- [ ] 1.1 In src/releases.ts split declaredVersion into a helper returning the valid package.json version of a commit or undefined (keep the FIRST_VERSION fallback for the first release).
- [ ] 1.2 In release(): when no version is requested and there is a newest release, use the declared version if compareVersions(declared, newest) > 0, else nextPatch.
- [ ] 1.3 Add the Spanish mismatch warning line to the opts.say summary when the tag's version differs from the declared one (only when a valid declared version exists).
- [ ] 1.4 Add tests in test/releases.test.ts (temp git repos via published()): ahead package.json used, equal and behind give nextPatch with warning, missing/invalid package.json gives no warning, explicit version differing warns and still publishes, matching gives no warning.
- [ ] 1.5 Document the behaviour in the `src/releases.ts` entry of docs/agents/self-update.md.
- [ ] 1.6 Add openspec/changes/zero-30c7b97c/ with proposal.md, tasks.md and specs/self-update/spec.md (Spanish prose, MUST/SHALL), then run npm run typecheck, npm test and npx openspec validate --all.
