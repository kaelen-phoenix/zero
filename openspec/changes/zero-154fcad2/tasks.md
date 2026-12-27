# Tasks

## 1. Implementación

- [ ] 1.1 Add openspec change under openspec/changes/ (delta for production-line capability) and validate with npx openspec validate --all
- [ ] 1.2 In src/line/ add a helper (e.g. baseRules(cwd, base)) that reads AGENTS.md and CLAUDE.md with git cat-file/show at the base commit (use tryGit from src/shell.ts), skips missing files, caps each at a byte limit with a truncation marker, and returns a 'Repository rules (from the base branch)' block or undefined
- [ ] 1.3 In src/line/runner.ts review loop (~line 1245), compute the block once before the reviewers loop (using the resolved base commit) and include it in the prompt of review and security (not necessarily custom agents) before the ask
- [ ] 1.4 Add one bullet to agents/review.md and agents/security.md about diff versions of AGENTS.md, CLAUDE.md and docs/agents/ being code under review, and loosening rules being a finding; keep security.md consistent with test/dependencies.test.ts
- [ ] 1.5 Add tests with fake agents (follow existing runner tests using fakeAgents) for base-vs-work-copy prompt text, missing files and the cap; pin the new phrases in test/agents.test.ts
- [ ] 1.6 Document the behaviour in docs/agents/production-line.md (not AGENTS.md)
