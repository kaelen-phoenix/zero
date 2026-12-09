# Integrations

Adapters that connect zero to each chat client. zero's core (`src/`) depends on no provider or client: everything specific to a client lives in `integrations/<client>/` and reaches zero only through generic interfaces (MCP, ACP, declared engines). Every adapter only registers the MCP server `zero mcp`; none has logic of its own.

| Client | Folder |
| --- | --- |
| Claude Code | [`claude-code/`](claude-code/README.md) |
| Codex | [`codex/`](codex/README.md) |
| OpenCode | [`opencode/`](opencode/README.md) |
| Antigravity | [`antigravity/`](antigravity/README.md) |
| Cursor | [`cursor/`](cursor/README.md) |

`zero install` registers Claude Code when it finds it and prints the matching example for the others.

## Not the adapters

The repository's own `.claude/`, `.opencode/` and `.agents/` folders are the development configuration of this repository (commands, skills and workflows used to work on zero itself). They stay where they are and are not adapters: nobody installs them to use zero.
