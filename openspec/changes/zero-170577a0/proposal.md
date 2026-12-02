# Proposal

## Why

La estación unjam (la que diagnostica qué traba una línea) va a tener reglas escritas para decidir si un test es intermitente. Solo puede llamarlo así si hay pruebas de que el mismo código pasó: otro intento de la misma rama o la rama base. Si el mismo test falla varias veces seguidas, o falla también en la base, lo trata como una regresión del código. Antes de contar las fallas, las agrupa por test y mensaje de error. Además nombra el patrón de la falla (tiempo, estado compartido, orden, red o entorno de la máquina) y manda a la máquina los problemas como EBUSY o carpetas bloqueadas. Cuando propone arreglar un test intermitente, el pedido exige correr ese test varias veces para validarlo, en vez de subir los reintentos a ciegas. Un test comprueba que esas reglas estén en las instrucciones, y la documentación del turno nocturno las describe.

## What Changes

- Unjam: criterios escritos para declarar un test intermitente
- Supuesto: The behaviour is a model prompt, so tests can only check that the criteria are in the text, not that the model follows them.
- Supuesto: test/wording.test.ts checks how person-facing text addresses people; agent instructions may say owner, but keep 'the person in charge' consistent with the rest of agents/unjam.md.
- Supuesto: The prompt does not always carry other attempts or the base branch's checks. The rules must then make the station say the evidence is missing, never invent it.
- Supuesto: The request comes from a scout proposal built on web data (note b848bb86): the criteria are written by the line itself, and no skill is fetched or installed.

## Capabilities

### New Capabilities
- `night-shift`: Unjam: criterios escritos para declarar un test intermitente

### Modified Capabilities

## Impact

Generado por zero para el trabajo 170577a0.
