# Proposal

## Why

Cuando Claude Code informa hasta cuándo vale la sesión guardada de claude.ai, zero lo recuerda y, si faltan menos de 10 días, lo avisa en español en `zero status` y en el panel, para que vuelvas a iniciar sesión antes de que el trabajo quede estacionado. Si el dato no llega (por ejemplo con CLAUDE_CODE_OAUTH_TOKEN o con una clave de API), no se muestra ningún aviso. También se sube la dependencia @anthropic-ai/claude-agent-sdk a ^0.3.318, la versión que trae el dato.

## What Changes

- Aviso de vencimiento de la sesión de claude.ai
- Supuesto: The installed node_modules has SDK 0.3.310; the bump needs network access to npm. If install is impossible, the field must still be read defensively from an untyped object so tests with fake results pass.
- Supuesto: The exact type/format of credential_expires_at is not verified in the repo (assumed ISO string or epoch); parsing accepts both and ignores invalid values.
- Supuesto: Whether a later call without the field should erase the stored expiry is ambiguous; chosen: keep the latest reported value (the spec's third scenario under 'Store' is deliberately simple: latest call that carries the field wins).
- Supuesto: Threshold 10 days is taken from the request (Claude Code's own); not configurable.
- Supuesto: AGENTS.md convention: panel/CLI text in Spanish and 'vos'; wording test must pass.
- Supuesto: Past lessons show npm test can exceed time limits in the box; run focused tests first.

## Capabilities

### New Capabilities
- `engine-budget`: Aviso de vencimiento de la sesión de claude.ai

### Modified Capabilities

## Impact

Generado por zero para el trabajo 3f277143.
