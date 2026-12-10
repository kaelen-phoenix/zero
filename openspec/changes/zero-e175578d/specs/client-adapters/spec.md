# Spec Delta

## Purpose

Queda escrito como regla que el núcleo de zero no depende de ningún proveedor ni cliente de chat, y la review la hace cumplir. Cada cliente (Claude Code, Codex, OpenCode, Antigravity, Cursor) tiene su carpeta en integrations/ con archivos de ejemplo y un README corto de instalación; lo que hoy `zero install` imprime como manual pasa a ser esos archivos. `zero install`, los README y el sitio apuntan a esos adaptadores y presentan a todos los clientes en plural, sin uno principal. Un test falla si src/ importa algo de integrations/ o nombra rutas de un cliente fuera de los adaptadores y de install.

## ADDED Requirements

### Requirement: Agnostic core rule
AGENTS.md MUST state that zero's core depends on no provider or chat client, that everything client-specific lives in integrations/<client>/ and is not imported from src/ except through generic interfaces (MCP, ACP, declared engines), and that agents/review.md MUST tell the review to report a change adding a provider dependency to the core as a finding.

#### Scenario: rule present
- **WHEN** a test reads AGENTS.md and agents/review.md
- **THEN** AGENTS.md contains the rule naming integrations/<client>/ and review.md instructs to report provider dependencies in the core as a finding

### Requirement: Adapter folders
The repository SHALL contain integrations/claude-code, integrations/codex, integrations/opencode, integrations/antigravity and integrations/cursor, each with a README.md explaining how to install it and example files holding the zero MCP server registration.

#### Scenario: folders complete
- **WHEN** a test lists integrations/
- **THEN** each of the five folders exists with a non-empty README.md and at least one example file (Claude Code: the plugin; others: config example)

### Requirement: Claude Code plugin manifest
integrations/claude-code/.claude-plugin/plugin.json SHALL be valid JSON named exactly "zero" (not containing "Claude"), and its MCP registration MUST only launch `zero mcp` with no logic of its own.

#### Scenario: manifest minimal
- **WHEN** a test parses plugin.json and the MCP config of the plugin
- **THEN** name is "zero", it contains no "claude" in the name, and the only server registered is zero with args ending in `mcp`

### Requirement: Install points to adapters
`zero install` SHALL mention the integrations/<client>/ folder of each client in its report (Codex, OpenCode, and Antigravity/Cursor entries), and the documentation MUST link to those folders.

#### Scenario: report mentions folders
- **WHEN** install() runs with a fake exec and an existing entry
- **THEN** reports for Codex and OpenCode contain `integrations/codex` and `integrations/opencode`, and Antigravity and Cursor have manual reports pointing to their folders

### Requirement: Plural compatibility message
README.md, README.es.md and site/ SHALL state that zero works with Claude Code, Codex, OpenCode, Antigravity, Cursor and any MCP client, with engines Claude, Codex, ACP agents or any CLI, with no provider presented as the main one.

#### Scenario: message in all places
- **WHEN** a test reads README.md, README.es.md, site/index.html and site/main.js
- **THEN** each lists the five clients and any MCP client in the same order and the site chat-clients list includes Antigravity and Cursor; README code blocks stay identical between languages

### Requirement: Core isolation test
A test MUST fail when any file under src/ imports from integrations/ or mentions a client config path (.claude, .codex, .opencode, .cursor, .agents, .gemini) outside src/engines/, src/install.ts and a short explicit allowlist of existing legitimate uses.

#### Scenario: clean core passes
- **WHEN** the test scans src/
- **THEN** no import of integrations/ and no client path outside the allowlist

#### Scenario: violation fails
- **WHEN** the scanner function is run on a sample source containing `import x from "../integrations/codex/a.js"` or `~/.cursor/mcp.json`
- **THEN** it reports a violation

### Requirement: Repo dev config documented
The repository's own .claude, .opencode and .agents folders SHALL stay in place and docs MUST explain that they are the development configuration of this repo, not the adapters.

#### Scenario: difference documented
- **WHEN** a test reads integrations/README.md
- **THEN** it mentions .claude, .opencode and .agents as repo development config distinct from adapters
