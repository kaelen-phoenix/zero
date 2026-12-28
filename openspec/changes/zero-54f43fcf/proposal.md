# Proposal

## Why

Los estados, el monitor, el gasto y los reportes se calculan más rápido cuando hay mucho historial: la base de datos de la fábrica gana dos índices (por fecha de fin de los trabajos y por fecha de inicio de los spans), así que ya no recorre las tablas enteras. Además, las métricas dejan de leer todas las aprobaciones desde el año 1970 y miran solo los últimos 30 días antes del período; una aprobación que empezó antes del período y terminó dentro se sigue contando. No hace falta migrar datos.

## What Changes

- Índices por fecha en jobs y spans y lectura acotada de aprobaciones
- Supuesto: approvals.timeoutHours is configurable without upper bound, so a configured wait over 30 days could be missed by the fixed lookback; accepted as the request suggests 30 days, noted in docs.
- Supuesto: EXPLAIN QUERY PLAN wording can vary by SQLite version; assert on the index name only.
- Supuesto: ORDER BY start, rowid in spansSinceAny may still need a sort step for ties, but the scan uses the index.
- Supuesto: Full npm test has timed out in this environment per townhall notes; run targeted tests (state, townhall) first.

## Capabilities

### New Capabilities

### Modified Capabilities
- `factory-observability`: Índices por fecha en jobs y spans y lectura acotada de aprobaciones

## Impact

Generado por zero para el trabajo 54f43fcf.
