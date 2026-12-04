# Proposal

## Why

La estación de revisión va a tener dos criterios nuevos y concretos en sus instrucciones (agents/review.md), escritos en casa y sin instalar nada. (1) Fallas silenciosas: cada catch o fallback que toque el cambio tiene que registrar el error, relanzarlo o explicar con un comentario por qué lo traga. Si un fallback cambia el resultado sin dejar rastro, el hallazgo es al menos `medium`, y `high` si esconde que falla un requisito. Lo que el repositorio declara best effort, como el townhall o el log, no se reporta mientras siga registrando. (2) Huecos de tests: por cada requisito o escenario de la especificación del trabajo, la revisión comprueba que haya al menos un test que fallaría si se quitara el cambio. Si no lo hay, cita el escenario. Son unas cuatro líneas más en inglés, con el tono del archivo, y un test que las fija.

## What Changes

- Review: criteria for silent failures and requirements without tests
- Supuesto: The test pins exact English words ("catch", "rethrow", "would fail", "cite"). The build must use those words in the bullets, or update the test and the spec together.
- Supuesto: The word "scenario" must appear on only one line of agents/review.md (and "catch" likewise), or the test's line lookup becomes ambiguous. It is assumed that no existing line contains them, which holds today.
- Supuesto: Stricter review may send more changes back. Only high or critical findings with confidence 8 or more block, so the silent-failure `medium` floor is recorded but does not block.
- Supuesto: Custom review agents (type review) use their own instructions and do not get these criteria. That is intended.
- Supuesto: test/wording.test.ts may scan agent files for 'owner'. The new bullets should avoid that word.

## Capabilities

### New Capabilities

### Modified Capabilities
- `production-line`: Review: criteria for silent failures and requirements without tests

## Impact

Generado por zero para el trabajo 213133e2.
