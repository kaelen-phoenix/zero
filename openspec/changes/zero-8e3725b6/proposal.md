# Proposal

## Why

Se agrega un archivo de tests, test/answer.test.ts, que prueba directamente cómo se responde a una pregunta de un trabajo: qué permiso queda guardado al aprobar cada tipo de pregunta, cómo se acumulan las aprobaciones, qué dice el motivo al rechazar (incluido "La rama X queda disponible.") y el error al responder a un trabajo que no está esperando. No se cambia código de producción.

## What Changes

- Tests for answering a job's question (src/line/answer.ts)
- Supuesto: The exact minimal factory definition for testFactory and whether updateJob accepts branch/source must be copied from existing tests (e.g. test/coord-actions.test.ts, test/runner.test.ts); source kind 'night-shift' may need a valid source shape.
- Supuesto: Full npm test has timed out or failed in earlier runs for environment reasons (box, UNDICI warning); run only the new test file plus typecheck for verification.
- Supuesto: Earlier spec attempts failed with an unexplained API 400; unrelated to the repo.
- Supuesto: The text in the request attributes the 'Se rechazó solo' wording to expired; code confirms it at answer.ts:41.

## Capabilities

### New Capabilities
- `job-question-answers`: Tests for answering a job's question (src/line/answer.ts)

### Modified Capabilities

## Impact

Generado por zero para el trabajo 8e3725b6.
