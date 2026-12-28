# Proposal

## Why

Se agrega a docs/agents/core.md un párrafo sobre src/secrets.ts: qué formas de secretos reconoce, la diferencia entre rechazar (findSecret) y ocultar (redact), y que es una defensa de último recurso cuya única lista de patrones es PATTERNS. No cambia ningún código ni el README.

## What Changes

- Document the secret redactor in the Core area file
- Supuesto: Not touching README, so README.md/README.es.md parity is unaffected; if new text quotes the README, both must change.
- Supuesto: src/line/packages.ts also imports REDACTED from secrets.ts; the doc may mention it as a sixth consumer, otherwise it is slightly incomplete (request lists seven modules counting config and coord).
- Supuesto: Wording test forbids 'owner' in person-facing documentation; use 'the person in charge'.
- Supuesto: Line numbers in the request (config.ts:904, protocol.ts:316) may drift; cite function names, not lines.

## Capabilities

### New Capabilities

### Modified Capabilities
- `factory-secrets`: Document the secret redactor in the Core area file

## Impact

Generado por zero para el trabajo c7e8e854.
