# Proposal

## Why

Se actualiza vite (dependencia indirecta de vitest) de 8.3.5 a 8.3.7 en package-lock.json para cerrar la alerta crítica de Dependabot #11 (GHSA-p4f5-76q4-ffq7), sin otros cambios.

## What Changes

- Update vite to 8.3.7
- Supuesto: vite is only transitive (via vitest), so no package.json change; if npm cannot resolve 8.3.7 use the lowest version fixing the advisory.
- Supuesto: Full npm test can be slow in the box (see townhall notes); failures unrelated to vite should not be attributed to this change.
- Supuesto: AGENTS.md says behaviour changes start as an OpenSpec change; a lockfile-only security bump changes no behaviour, so none is added.

## Capabilities

### New Capabilities
- `dependency-security`: Update vite to 8.3.7

### Modified Capabilities

## Impact

Generado por zero para el trabajo 14a86c53.
