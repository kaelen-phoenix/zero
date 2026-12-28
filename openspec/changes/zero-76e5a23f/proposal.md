# Proposal

## Why

Los resúmenes de lo que la caja intentó alcanzar (conexiones, bloqueos, sospechosos, totales por sitio) se calculan dentro de la base de datos en lugar de cargar todas las filas en memoria. Además, una ráfaga de rechazos idénticos sin trabajo en el mismo día UTC ocupa una sola fila con un contador (`count`), así que la tabla deja de crecer sin límite. Los números y las pantallas que ya existen no cambian: todo lo que antes contaba filas ahora suma `count`. Una base de datos anterior se migra sola. Con esto queda en verde la etapa 1, que venía dejando 4 tests en rojo; la persona a cargo recibe la lista de los tests que fallaban y la confirmación de que ya pasan.

## What Changes

- Egress en SQL y agrupación de rechazos (etapa 1 de Robustez de la caja)
- Supuesto: The names of the 4 failing tests are not in the logs; the hypothesis is that existing tests count rows (one per refusal) or call listEgress on merged rows. The build must reproduce them first rather than guess.
- Supuesto: Merging changes the meaning of a row: `at` stays the first time of the day and `last_at` the last; `seq` of a merged row stays the old one, which is safe only because merged rows have no job and the runner check filters by job.
- Supuesto: Notes say earlier `npm test` runs hit the 120-minute verify limit inside the isolation box; this attempt's logs show a 403 s run with real failures, so slowness is treated as a separate environment issue, not caused by this change.
- Supuesto: `at` day is compared in UTC with substr(at,1,10), assuming ISO-8601 UTC timestamps from the gate; a non-UTC offset in `at` would split days differently.
- Supuesto: The branch zero/e40bc485 holds the spec (commit 61d2632) but its openspec change files are not on this branch; stage 1 only needs to implement the egress requirements, and the remaining stages are out of scope.
- Supuesto: Docs: the change goes in docs/agents/box-and-egress.md; README.md and README.es.md are only touched in stage 5, so test/docs.test.ts parity is unaffected.

## Capabilities

### New Capabilities

### Modified Capabilities
- `isolation-box`: Egress en SQL y agrupación de rechazos (etapa 1 de Robustez de la caja)

## Impact

Generado por zero para el trabajo 76e5a23f.
