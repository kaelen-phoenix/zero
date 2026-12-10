# Proposal

## Why

Queda escrito como regla que el núcleo de zero no depende de ningún proveedor ni cliente de chat, y la review la hace cumplir. Cada cliente (Claude Code, Codex, OpenCode, Antigravity, Cursor) tiene su carpeta en integrations/ con archivos de ejemplo y un README corto de instalación; lo que hoy `zero install` imprime como manual pasa a ser esos archivos. `zero install`, los README y el sitio apuntan a esos adaptadores y presentan a todos los clientes en plural, sin uno principal. Un test falla si src/ importa algo de integrations/ o nombra rutas de un cliente fuera de los adaptadores y de install.

## What Changes

- Agnostic core rule and ordered client adapters under integrations/
- Supuesto: The scanner needs an allowlist: src/skills.ts (defaultClaudeHome, .claude-plugin), src/config.ts protectedPaths (.claude/**, .agents/**) and src/format.ts mention client paths today; assumed legitimate and allowlisted rather than refactored.
- Supuesto: Cursor and Antigravity MCP config formats are not verified on this machine; examples use the common mcpServers JSON shape and READMEs say so; install keeps printing them as manual.
- Supuesto: The Claude Code plugin is only as an example folder; publishing to a marketplace is out of scope. Plugin MCP file format assumed `.mcp.json` with mcpServers.
- Supuesto: README tests require identical code blocks in both languages; the edits must be mirrored.
- Supuesto: Wording test: docs in third person must not say 'owner'/'vos' wrongly; keep Spanish for what zero prints.
- Supuesto: Townhall blockers about npm ci/box failures are environmental, not related to this change.

## Capabilities

### New Capabilities
- `client-adapters`: Agnostic core rule and ordered client adapters under integrations/

### Modified Capabilities

## Impact

Generado por zero para el trabajo e175578d.
