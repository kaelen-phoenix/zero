# Tasks

## 1. Implementación

- [ ] 1.1 In src/engines/claude.ts `claudeOptions`, add `disableSkillShellExecution: true` to the `settings` object (line 48). Extend the comment above it to say that inline shell commands in skills (the !`...` lines, which run before the model reads the skill and outside allowedTools, disallowedTools, permissionMode and hooks) are never run.
- [ ] 1.2 In test/skills.test.ts, test 'isolates every run from hooks, host memory and outside MCP servers' (around line 234), update the `toEqual` for `o.settings` to include `disableSkillShellExecution: true`. Optionally mention skill shell commands in the test name.
- [ ] 1.3 In docs/agents/engines.md, in the sentence describing `claudeOptions` settings (the one listing `disableAllHooks` and `autoMemoryEnabled: false`), add that `disableSkillShellExecution: true` keeps skills' inline !`command` lines from running for every station and access level.
- [ ] 1.4 Run `npm run typecheck`, `npm test` and `npx openspec validate --all`.
