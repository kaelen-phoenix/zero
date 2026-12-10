# Proposal

## Why

Cuando las pruebas corren dentro de la caja (2 CPUs y 4 GB), vitest va a calcular cuántos procesos paralelos usar con los límites reales de la caja y no con los del equipo anfitrión. Así la corrida de `npm test` no satura CPU ni memoria y deja de pasarse de los 120 minutos. Fuera de un contenedor el resultado no cambia, y ZERO_TEST_WORKERS sigue mandando si está definido.

## What Changes

- Vitest workers sized by the box's cgroup limits
- Supuesto: process.constrainedMemory() returns 0 or the host value on some systems; treated as absent when 0 and otherwise only tightens.
- Supuesto: Only cgroup v2 cpu.max is read; cgroup v1 (cpu.cfs_quota_us) is ignored, falling back to current behaviour.
- Supuesto: Fractional quotas are floored; the floor of 2 workers still applies, so a 1-CPU box gets 2.
- Supuesto: process.availableMemory may be missing in type definitions of older @types/node; guard with optional call and cast if needed.
- Supuesto: Does not by itself prove the e40bc485 timeout was caused by oversubscription; a hang cause may remain (see followUps).

## Capabilities

### New Capabilities
- `test-suite-stability`: Vitest workers sized by the box's cgroup limits

### Modified Capabilities

## Impact

Generado por zero para el trabajo 8ea01e97.
