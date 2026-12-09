# Tasks

## 1. Implementación

- [ ] 1.1 Add the agnostic-core rule to AGENTS.md Conventions (CLAUDE.md already only points there) and a review instruction in agents/review.md; add integrations/ to docs/agents/core.md (documentation of area) and an openspec change under openspec/changes/.
- [ ] 1.2 Create integrations/README.md (index; explains .claude/.opencode/.agents are this repo's dev config and stay) and the five adapter folders with short READMEs and examples: claude-code/.claude-plugin/plugin.json (name zero) + .mcp.json running `zero mcp`; codex/config.toml; opencode/opencode.json; antigravity and cursor (.cursor/mcp.json style) MCP JSON examples.
- [ ] 1.3 Update src/install.ts manualInstructions to add Antigravity and Cursor entries and reference integrations/<client>/ in details (Spanish text); keep existing installer tests green and extend them; update src/cli.ts help line to be plural.
- [ ] 1.4 Rewrite the compatibility message in README.md and README.es.md (line 7 and install comment line 73) and site/index.html + site/main.js (clients list with Antigravity and Cursor, install.install text, compat note), no provider first; link integrations/ from both READMEs identically.
- [ ] 1.5 Add test/core-agnostic.test.ts with an exported-in-test scanner over src/, allowlist (src/engines/**, src/install.ts, src/skills.ts, src/config.ts protectedPaths, src/format.ts hint), plus tests for the adapter folders, plugin manifest, rule text and plural message; run typecheck, npm test and openspec validate.
