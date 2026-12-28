# Proposal

## Why

Cuando la fábrica trabaja en varias máquinas y hay que actualizar un pull request ya entregado, hoy la propia máquina sube la rama como progreso justo antes de integrar. Después se niega a actualizar el PR porque ve la rama remota en otro punto. Con este cambio la actualización acepta que la rama remota esté donde se dejó la entrega o en el punto que esta misma máquina subió como progreso. Si alguien más movió la rama a otro punto, sigue negándose con el mismo mensaje. Así los trabajos de actualización dejan de agotar intentos por este motivo.

## What Changes

- Actualizar un PR con coordinación activa sin que el push de progreso lo bloquee
- Supuesto: Chose passing the known sha over skipping pushProgress during a refresh: the build loop's checkpointPush (runner.ts:1173) also pushes during refreshes, so skipping only one call would not fix it.
- Supuesto: The pushed sha could be stale from an older attempt; it is only accepted as an extra allowed value and the push stays non-forced, so a non-descendant tip still fails.
- Supuesto: Setting up a PR-refresh job in the test may need helpers from the auto-merge tests (prRefresh kv and delivered job); the builder must find them.
- Supuesto: scrubBranch at runner.ts:303 protects only base and refresh.head; if progress-pushed commits needed rewriting the push would fail non-fast-forward, but pushProgress already scrubs them first.

## Capabilities

### New Capabilities
- `pull-request-update`: Actualizar un PR con coordinación activa sin que el push de progreso lo bloquee

### Modified Capabilities

## Impact

Generado por zero para el trabajo bb285c10.
