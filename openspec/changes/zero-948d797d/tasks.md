# Tasks

## 1. Implementación

- [ ] 1.1 Create the OpenSpec change under openspec/changes/ (e.g. claude-compaction-window) with proposal.md, tasks.md and a delta spec for factory-observability; run `npx openspec validate --all`.
- [ ] 1.2 src/engines/types.ts: add optional `compactions?: { count: number; preTokens: number; trigger: string }` to EngineResult with a doc comment (engine-neutral).
- [ ] 1.3 src/engines/claude.ts: add CLAUDE_CODE_AUTO_COMPACT_WINDOW: "1000000" to the fixed env values in claudeOptions (after ...process.env and ...req.env), with a comment about Claude Code 2.1.334 lowering the default to 400K and the repository's autoCompactWindow setting.
- [ ] 1.4 src/engines/claude.ts: in the message loop of run, handle `message.type === 'system' && message.subtype === 'compact_boundary'`, counting and keeping compact_metadata.pre_tokens and trigger; attach `compactions` (only when count > 0) to every returned result path (cut, no result, claudeResult output, thrown error) via a small helper, keeping claudeResult/claudeThrown signatures compatible.
- [ ] 1.5 src/agent.ts: in the span end attributes add zero.compactions and zero.compaction.pre_tokens when result.compactions is present (do not need to change AgentRun).
- [ ] 1.6 Tests: extend test/skills.test.ts (env pinned, not overridable by process.env or req.env) and add a fake-SDK test next to test/engines-claude-timeout.test.ts for the counting (success, error and none cases); add a runAgent span-attribute test following the existing agent tests with a fake engine.
- [ ] 1.7 Document in docs/agents/engines.md (the engines area, next to the CLAUDE_CODE_DISABLE_FEATURE_FLAGS paragraph) the pinned window and the span attributes; do not edit AGENTS.md. Keep wording rules (test/wording.test.ts).
- [ ] 1.8 Run npm run typecheck, npm test and npx openspec validate --all.
