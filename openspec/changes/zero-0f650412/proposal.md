# Proposal

## Why

Un valor guardado y corrupto del estado de fusión dejará de cortar toda la pasada de auto-merge: se leerá como ausente y los demás pull requests se seguirán atendiendo. Para eso hay un único lector de JSON del kv (reemplaza cuatro copias) y un lector del estado de fusión que usan automerge, train, discard, el panel y los comentarios. Una clave que falta se sigue leyendo como antes.

## What Changes

- Un solo lector de JSON del kv y del estado de fusión
- Supuesto: The full npm test run has timed out in the box for earlier jobs; run only the relevant test files plus typecheck if needed.
- Supuesto: src/telemetry/otlp.ts has another readJson taking text rather than a store; left out of scope as it has a different signature.
- Supuesto: Callers that spread a parsed state when writing back (app.ts, automerge.ts raw reads) need care so a corrupt value is treated as empty state, not crash; assumed acceptable.
- Supuesto: The request lists 19 call sites; every mergeKey JSON.parse found by grep is covered, but writes via setKv are untouched.

## Capabilities

### New Capabilities

### Modified Capabilities
- `production-line`: Un solo lector de JSON del kv y del estado de fusión

## Impact

Generado por zero para el trabajo 0f650412.
