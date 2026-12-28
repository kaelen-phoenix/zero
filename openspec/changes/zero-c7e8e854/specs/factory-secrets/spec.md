# Spec Delta

## ADDED Requirements

### Requirement: Recognised shapes documented
docs/agents/core.md MUST name `src/secrets.ts` and list the shapes it recognises: Anthropic and OpenAI keys, GitHub tokens (ghp_, gho_, github_pat_), AWS AKIA, Google AIza, Meta IGAA/EAA, Slack xox*, PRIVATE KEY blocks, and the assignments `password:`, `token=`, `api_key=` where only the value is hidden.

#### Scenario: shapes present
- **WHEN** a test reads docs/agents/core.md
- **THEN** it contains `src/secrets.ts`, `AKIA`, `AIza`, `IGAA`, `xox`, `PRIVATE KEY`, `github_pat_` and `api_key`

### Requirement: Reject versus redact documented
docs/agents/core.md MUST explain that `findSecret` makes the caller reject the text (the factory file in `parseFactory` of src/config.ts and coordination line records in `readLineRecord` of src/coord/protocol.ts) while `redact` replaces the value with `[REDACTED]` (townhall, `publicText`, proposals published as issues, package install output).

#### Scenario: both behaviours present
- **WHEN** a test reads docs/agents/core.md
- **THEN** it contains `findSecret`, `redact`, `[REDACTED]`, `parseFactory`, `readLineRecord`, `publicText` and `src/package-install.ts`

### Requirement: Limits and extension point documented
docs/agents/core.md MUST state that the redactor is a last line of defence, not a vault, that its list is not exhaustive, and that a new pattern goes in `PATTERNS`, the only list.

#### Scenario: limits present
- **WHEN** a test reads docs/agents/core.md
- **THEN** it contains `PATTERNS` and the words "not exhaustive" and "not a vault"

### Requirement: Existing guards stay green
The change MUST NOT alter code, and the documentation, wording and agnostic tests MUST still pass.

#### Scenario: suite passes
- **WHEN** `npm test` and `npx openspec validate --all` run
- **THEN** they pass and `git diff` touches only docs/agents/core.md and the openspec change files
