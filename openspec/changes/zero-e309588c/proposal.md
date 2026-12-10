# Proposal

## Why

Cuando `npm test` falla dentro de la caja, el mensaje que ve el agente de build (y el townhall) ahora termina con el resumen de fallas del runner de tests, que sale por stdout, en lugar de quedar tapado por avisos de stderr. Así el agente sabe qué test falló y no gasta intentos a ciegas.

## What Changes

- Box verify shows the failing test, not stderr noise
- Supuesto: Stdout is not interleaved with stderr in the box (separate pipes), so ordering across streams is lost; chosen trade-off per the request (stderr first, stdout last).
- Supuesto: If stdout alone exceeds 8000 chars the stderr is dropped from feedback, which is acceptable since the summary is at the end of stdout.
- Supuesto: Behaviour changes should start as an OpenSpec change under openspec/changes/; the build should add a small change there (proposal/spec delta) if validate requires it.
- Supuesto: machineTrouble() scans the full output; order change does not affect its matching.

## Capabilities

### New Capabilities
- `box-verify-output`: Box verify shows the failing test, not stderr noise

### Modified Capabilities

## Impact

Generado por zero para el trabajo e309588c.
