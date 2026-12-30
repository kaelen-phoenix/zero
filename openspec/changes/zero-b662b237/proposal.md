# Proposal

## Why

Cuando a un agente se le niegan herramientas mientras trabaja, vas a poder verlo sin consultar los datos guardados. `zero trace` lo dice en la línea de ese agente, por ejemplo «3 herramientas negadas: Bash, WebFetch». La vista de línea del panel muestra el mismo texto en el detalle de cada estación, junto a la duración, el costo y el motor. Si la estación llamó a varios agentes, se suman las cantidades y se juntan los nombres sin repetir. Solo se ven la cantidad y los nombres, nunca lo que recibió la herramienta. Si no hubo negadas, no aparece nada. Es información: no cambia permisos ni resultados.

## What Changes

- Mostrar las herramientas negadas en `zero trace` y en la vista de línea
- Supuesto: La cantidad cuenta negaciones, no herramientas distintas: «3 herramientas negadas: Bash, WebFetch» puede ser Bash dos veces y WebFetch una. Se respeta el texto de ejemplo del pedido.
- Supuesto: El detalle de una estación describe su última ejecución, y en construcción, verificación, revisión y seguridad solo la del intento actual, igual que hoy la duración y el costo. Las negadas de intentos anteriores se ven en `zero trace`.
- Supuesto: El dato se escribe cuando termina la llamada del agente, así que no aparece mientras sigue en curso.
- Supuesto: Hoy solo el adaptador de Claude informa herramientas negadas; con otros motores no va a aparecer nada aunque las haya habido.
- Supuesto: Se asume que los nombres de herramientas no contienen ', ', porque así se guardan unidos en el span.
- Supuesto: El cambio de OpenSpec de este trabajo sale de esta especificación. Los requisitos van como agregados con nombres nuevos, porque los de herramientas negadas de zero-38b788e2 siguen sin archivar.

## Capabilities

### New Capabilities

### Modified Capabilities
- `factory-observability`: Mostrar las herramientas negadas en `zero trace` y en la vista de línea

## Impact

Generado por zero para el trabajo b662b237.
