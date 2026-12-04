# Proposal

## Why

Hoy el turno nocturno (scout) mira cada línea entera todas las noches con el mismo pedido, así que vuelve una y otra vez a las mismas zonas. Con este cambio, cada línea guarda un registro chico. Ahí queda el foco de la última noche, dentro de una rotación fija: tests sin cubrir, rendimiento, simplificación, documentación y experiencia de uso. También quedan las rutas que tocaban las propuestas de las últimas noches. Scout recibe dos secciones nuevas: «Foco de esta noche», con el foco que le toca, y «Zonas ya revisadas», con esas rutas, que lee como datos. Los fallos y el resumen de los últimos 30 días siguen yendo antes que el foco. El foco pasa al siguiente solo cuando scout devolvió una respuesta válida. Si la línea se saltea por tener demasiadas propuestas pendientes, o si scout falla, el foco no cambia. Se documenta en docs/agents/night-shift.md y en los README, y hay tests que comprueban la rotación y el contenido del pedido.

## What Changes

- Scout: un foco rotativo por noche y memoria de las zonas ya revisadas
- Supuesto: Assumption: 'rutas de las propuestas de las últimas noches' means the paths of the proposals zero accepted and stored (after filterProposals), kept for the last 7 scout runs with valid output on that line, not for 7 calendar nights.
- Supuesto: Assumption: a valid run that returns zero proposals still advances the focus and records an empty night, so a focus with nothing to propose does not stall the rotation.
- Supuesto: The focus is guidance in the prompt only; zero does not reject proposals outside the focus, so the agent may still propose around unjam or conflicts when the digest shows failures (intended: failures keep priority).
- Supuesto: scoutPass stamps kv `scout:<line>` before scoutLine, so a failed run uses up the period and the same focus is retried in the next period; the rotation is per successful run, not per calendar night.
- Supuesto: The kv record lives only in the local state.db; in a distributed factory each machine keeps its own rotation per line.
- Supuesto: The README bullet must keep README.md and README.es.md structurally identical or test/docs.test.ts fails.

## Capabilities

### New Capabilities
- `night-shift`: Scout: un foco rotativo por noche y memoria de las zonas ya revisadas

### Modified Capabilities

## Impact

Generado por zero para el trabajo cce2e0da.
