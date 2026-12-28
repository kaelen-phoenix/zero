# Proposal

## Why

La pestaña "Sala de control" del panel se refresca cada segundo y hoy lee de la base todos los trabajos de la historia de la fábrica para mostrar solo las últimas 24 horas. Con este cambio lee únicamente los trabajos que tuvieron actividad en esa ventana (creados, terminados o aún abiertos) y busca por id los pocos trabajos más viejos que tienen actividad reciente. Lo que se ve en pantalla no cambia, pero el costo deja de crecer con la historia.

## What Changes

- La sala de control lee solo los trabajos recientes
- Supuesto: `since` is compared as an ISO string; created_at/finished_at are ISO stamps from store.stamp(), so lexical comparison matches the existing finishedSince.
- Supuesto: The jobs list also feeds `s.running/waiting/queued` via storedStatus, which is separate and untouched.
- Supuesto: Running jobs older than the window are included by status, so very long-lived open jobs still count, which is bounded by open jobs only.
- Supuesto: A job finished in the window but created earlier is included by finished_at, so decisions stay correct; a span job missing from byId only affects `line` lookup, so it is not added to the jobs iteration.
- Supuesto: No index on created_at/finished_at is assumed to exist; the query could still scan the jobs table (cheap compared to JSON-decoding every row), and adding an index is left optional.

## Capabilities

### New Capabilities
- `control-room`: La sala de control lee solo los trabajos recientes

### Modified Capabilities

## Impact

Generado por zero para el trabajo 67d2e777.
