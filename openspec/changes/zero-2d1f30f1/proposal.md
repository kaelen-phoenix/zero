# Proposal

## Why

Las migraciones de base de datos no tienen que trabar la fábrica. Cuando una solicitud de cambio choca solo porque otra ya usó el mismo número de migración, el resolvedor de conflictos la renombra con la siguiente versión libre o con una marca de tiempo posterior, en lugar de fallar o dejar dos migraciones con la misma versión. Esta etapa cubre solo eso; los permisos permanentes por línea y los avisos de permisos pendientes llegan en las etapas siguientes.

## What Changes

- Renumerar migraciones duplicadas al mezclar la base en la rama de una solicitud de cambio, sin gastar un intento de build.

## Capabilities

### New Capabilities
- `migration-renumbering`: Renumerar migraciones duplicadas al actualizar una rama

### Modified Capabilities

## Impact

`src/line/migrations.ts`, `src/line/runner.ts`, `docs/agents/production-line.md`.
