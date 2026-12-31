# Proposal

## Why

Cuando un pull request agote sus arreglos automáticos, la fábrica ya no lo va a dejar directamente con «falta arreglarlo a mano». Primero el destrabador lo mira una vez, sin tocar código: lee los registros de los checks que fallaron, lo que ya se intentó y qué cambió en la rama base, y decide cuál es la causa. Según la causa, la fábrica: - actualiza el pull request con la base; - vuelve a correr los checks; - espera a que se funda otro pull request del que depende; o - hace un último arreglo con un enfoque distinto y explica en qué se diferencia de los anteriores. Solo te pregunta cuando hace falta algo tuyo: una decisión, una credencial, un permiso o tocar una ruta protegida. La pregunta aparece como comentario en el pull request y en el estado de la fábrica, y dice qué pasa, qué se probó y qué podés hacer. No cambian las protecciones: no se funde en rojo ni se tocan rutas protegidas.

## What Changes

- Buscar otro camino antes de dejar parado un pull request
- Supuesto: La «pregunta» es un comentario en el pull request más el motivo en el estado, no un trabajo en espera con aprobar o rechazar: el trabajo ya está entregado y estacionarlo lo sacaría de la vigilancia. No tiene plazo ni respuesta por defecto, y no bloquea nada.
- Supuesto: Solo cubre los arreglos de checks fallidos. Las 2 resoluciones de conflictos agotadas siguen como hoy.
- Supuesto: Se aplica donde ya corren los arreglos automáticos (líneas con autoMerge o trenes), sin importar la autonomía de la iniciativa. No se aplica a pull requests vigilados solo porque se pidió fundirlos.
- Supuesto: El diagnóstico corre aunque unjam.urgentAfterHours sea 0; solo unjam: off lo apaga. Usa el motor y los límites de la estación unjam.
- Supuesto: El último arreglo cuenta en unjam.maxJobsPerDay (2 por defecto). Con 0 nunca corre: en ese caso se pregunta a la persona en lugar de esperar.
- Supuesto: «No debilitar ni saltear pruebas» no se puede garantizar mecánicamente: se apoya en la instrucción al agente y en las revisiones y el verify existentes. Las rutas protegidas y el no fundir en rojo sí los hace cumplir zero.
- Supuesto: Los registros de CI son texto de terceros. El diagnóstico es de solo lectura y zero solo acepta una causa de la lista y un número de pull request que verifica; el enfoque propuesto llega a build marcado como datos.
- Supuesto: La espera de una dependencia sigue sujeta a la expiración de 14 días del pull request.
- Supuesto: Un zero reintentar de la persona reinicia los arreglos como hoy, pero no borra que el último arreglo de rescate ya se usó ni los diagnósticos por punta. Si la misma punta vuelve a agotarse, se aplica el veredicto guardado sin llamar otra vez al agente.
- Supuesto: El historial de intentos empieza a registrarse con este cambio. Para pull requests ya agotados, el diagnóstico solo tiene los commits de la rama y el último feedback.
- Supuesto: En una fábrica distribuida el registro del rescate es local de la máquina, igual que MergeState.

## Capabilities

### New Capabilities

### Modified Capabilities
- `production-line`: Buscar otro camino antes de dejar parado un pull request

## Impact

Generado por zero para el trabajo fcd36438.
