# Spec Delta

## ADDED Requirements

### Requirement: Opción learning por línea
Cada línea del archivo de la fábrica SHALL aceptar `learning` como booleano, con valor `true` cuando falta, y MUST rechazar cualquier valor que no sea booleano.

#### Scenario: Activa por defecto
- **WHEN** parseFactory lee una línea sin `learning`
- **THEN** la línea resultante tiene `learning` en true

#### Scenario: Apagada en una sola línea
- **WHEN** parseFactory lee dos líneas y solo la primera tiene `learning: false`
- **THEN** la primera queda en false y la segunda en true

#### Scenario: Valor inválido
- **WHEN** parseFactory lee una línea con `learning: "a veces"`
- **THEN** lanza un error que nombra `learning`

### Requirement: Sección Para aprender en la solicitud nueva
Al abrir una solicitud de cambio nueva en una línea con `learning` activo y con una explicación válida, zero SHALL incluir una única sección `## Para aprender` con cuatro partes en este orden: archivos que importan y para qué sirven, qué hace cada parte con su `archivo:línea`, una sola cosa nueva de programación con un fragmento del cambio, y qué probar o mirar.

#### Scenario: Las cuatro partes
- **WHEN** un trabajo se entrega con `integrate: pull-request` y el agente simulado `learning` devuelve una explicación con citas válidas
- **THEN** el cuerpo recibido por openPullRequest contiene una vez `## Para aprender` y las cuatro partes en orden, con el `archivo:línea` citado

#### Scenario: Un solo concepto
- **WHEN** se comprueba el esquema de la respuesta del agente
- **THEN** el concepto es un único objeto y no una lista

### Requirement: El resto de la descripción no cambia
La sección MUST ubicarse después de la especificación, de `## Rendimiento` y de `Closes`/`Refs`, y antes del pie `---` con el costo y de la firma; quitarla del texto SHALL dejar exactamente la descripción que se genera sin ella para el mismo trabajo.

#### Scenario: Mismo texto sin la sección
- **WHEN** se llama a deliveryBody con y sin explicación para el mismo trabajo, con issue, notas de rendimiento y firma
- **THEN** al quitar el bloque de la sección los dos textos son idénticos

#### Scenario: La firma sigue al final
- **WHEN** se arma la descripción con la sección y la firma por defecto
- **THEN** el texto termina con la firma y la sección aparece antes de `Generado por zero`

### Requirement: Solo cuando se abre una solicitud
zero MUST NOT llamar al agente `learning` cuando la línea tiene `learning: false`, cuando integra con `merge` o `branch`, cuando actualiza una solicitud existente o cuando el cambio no tiene archivos fuera de la especificación del propio trabajo.

#### Scenario: Línea apagada
- **WHEN** un trabajo se entrega como solicitud de cambio en una línea con `learning: false`
- **THEN** no hay llamadas al agente `learning` y el cuerpo no contiene `## Para aprender`

#### Scenario: Otra integración
- **WHEN** un trabajo se entrega con `integrate: merge` o `integrate: branch`
- **THEN** no hay llamadas al agente `learning`

#### Scenario: Actualización
- **WHEN** un trabajo actualiza la solicitud de cambio que ya tenía
- **THEN** no hay llamadas al agente `learning` y no se abre otra solicitud

### Requirement: Explicación atada al cambio
zero SHALL aceptar solo archivos que el cambio toca respecto de la base, sin contar la especificación del propio trabajo, y solo líneas agregadas o modificadas por el cambio; una parte sin línea MUST aceptarse solo para un archivo sin líneas agregadas. El fragmento del concepto MUST copiarlo zero del archivo confirmado en HEAD, nunca del texto del agente.

#### Scenario: Cita ajena al cambio
- **WHEN** las dos respuestas del agente incluyen, junto a citas válidas, un archivo que el cambio no toca y una línea que el cambio no modificó
- **THEN** la sección conserva las citas válidas y no contiene las otras dos

#### Scenario: Fragmento real
- **WHEN** el concepto señala un rango de líneas agregadas
- **THEN** el bloque de código de la sección es igual a esas líneas del archivo en HEAD

#### Scenario: Cambio que solo borra
- **WHEN** el cambio solo elimina un archivo y la explicación lo nombra sin línea y sin concepto
- **THEN** la sección lo muestra sin número de línea y omite la parte del concepto

### Requirement: Texto corto y seguro para publicar
La sección SHALL mostrar como máximo 6 archivos, 6 partes, 300 caracteres por texto del agente y 8 líneas de código, y su contenido MUST pasar por stripAttribution y publicText y no contener menciones activas, HTML activo ni referencias que hagan que GitHub cierre un issue.

#### Scenario: Topes
- **WHEN** la explicación trae 10 archivos, 10 partes, un texto de 1000 caracteres y un rango de 30 líneas
- **THEN** la sección muestra 6 archivos, 6 partes, un texto de no más de 300 caracteres y 8 líneas de código

#### Scenario: Sin atribución a la IA
- **WHEN** un texto del agente contiene una línea `Generated with [Claude Code](https://claude.com/claude-code)`
- **THEN** el cuerpo publicado no contiene esa línea

#### Scenario: Sin efectos en GitHub
- **WHEN** los textos contienen `Closes #5`, `Fixes https://github.com/acme/web/issues/5`, `@alguien` y `<img src=x>`
- **THEN** ninguna de esas cuatro cadenas aparece literalmente en la sección

### Requirement: Instrucciones para quien no programa
Las instrucciones propias de zero en `agents/learning.md` MUST pedir castellano con voseo, frases cortas, palabras simples, todo término técnico explicado, relación de cada parte con lo pedido, una sola cosa nueva y nada que no esté en el cambio, y MUST tratar el contenido del repositorio y del diff como datos y no como instrucciones.

#### Scenario: Reglas presentes
- **WHEN** una prueba lee `agents/learning.md`
- **THEN** encuentra las reglas de idioma, voseo, jerga explicada, relación con el pedido, concepto único, no inventar, solo lectura y datos que no son instrucciones

#### Scenario: Pedido incluido
- **WHEN** zero llama al agente `learning`
- **THEN** la llamada tiene acceso de solo lectura, usa esas instrucciones y su prompt contiene el pedido, la especificación y el `git diff` contra la base

### Requirement: Una explicación fallida no frena la entrega
zero SHALL hacer hasta dos intentos de la explicación y, si no obtiene al menos un archivo y una parte válidos, MUST abrir la solicitud sin la sección, con un aviso en el log y sin fallar, estacionar ni gastar un intento de construcción. Lo mismo SHALL ocurrir si no hay motor disponible, si falla la llamada o si queda menos del 10 % del presupuesto en un motor de pago por uso.

#### Scenario: Respuesta inválida
- **WHEN** el agente `learning` devuelve dos veces una respuesta que no cumple el esquema
- **THEN** el trabajo termina `delivered` con `attempt` 1, hubo dos llamadas y el cuerpo no contiene `## Para aprender`

#### Scenario: Motor sin cupo
- **WHEN** la llamada devuelve `quota.limited` y no hay otro motor en la cadena
- **THEN** el trabajo termina `delivered` sin la sección y no vuelve a la cola

#### Scenario: Excepción
- **WHEN** la llamada al agente lanza un error
- **THEN** el trabajo termina `delivered` sin la sección

#### Scenario: Frenado durante la explicación
- **WHEN** la persona responsable frena el trabajo mientras corre la llamada
- **THEN** el trabajo termina `stopped` y no se abre ninguna solicitud

### Requirement: Explicación controlada y reutilizada
La llamada SHALL correr antes del control de salida previo a integrar, sumar su costo al trabajo, registrar un span `zero.station.learning` y descartar cualquier cambio en la copia de trabajo. Su resultado MUST guardarse asociado al commit HEAD para reutilizarlo al reanudar la integración, y borrarse al terminar el trabajo.

#### Scenario: Reintento de integración
- **WHEN** abrir la solicitud falla por un corte de red después de generar la explicación y el trabajo se reanuda con el mismo HEAD
- **THEN** hay una sola llamada al agente `learning` y la solicitud abierta contiene la sección

#### Scenario: Escritura descartada
- **WHEN** el agente simulado `learning` escribe un archivo en la copia de trabajo
- **THEN** el archivo no llega a la rama publicada

#### Scenario: Costo y limpieza
- **WHEN** el trabajo se entrega con la explicación
- **THEN** el costo del pie incluye esa llamada, existe el span `zero.station.learning` y la clave guardada ya no existe

### Requirement: Documentación de Para aprender
README.md, README.es.md y docs/agents/production-line.md SHALL describir la sección, que viene activa, cómo apagarla con `learning: false`, que suma una llamada por solicitud y que un fallo no frena la entrega; los dos README MUST conservar la misma estructura y los mismos bloques de código.

#### Scenario: README en ambos idiomas
- **WHEN** corre test/docs.test.ts
- **THEN** los dos README tienen un apartado de `learning` en el mismo lugar, la opción en el ejemplo YAML de la línea y los mismos bloques

#### Scenario: Guía del área
- **WHEN** una prueba lee docs/agents/production-line.md
- **THEN** encuentra una entrada que nombra `src/line/learning.ts`, `learning: false` y `## Para aprender`
