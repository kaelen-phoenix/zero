# Proposal

## Why

Si la máquina se duerme por inactividad, la fábrica se detiene. Hoy zero no hace nada para evitarlo.

## What Changes

- Configuración nueva `keepAwake` (working, always, off) y `keepAwakeLid`.
- Un auxiliar por plataforma, atado al pid de zero, sin permisos de administrador.
- Visibilidad en `zero status` y el panel, y edición en `zero setup` y el panel.

## Capabilities

### New Capabilities
- `keep-awake`: mantener la máquina despierta mientras la fábrica trabaja

### Modified Capabilities

## Impact

`src/config.ts`, `src/keep-awake.ts`, el daemon, `zero status`, el panel, `zero setup` y los README.
