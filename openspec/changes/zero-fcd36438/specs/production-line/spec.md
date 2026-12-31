# Spec Delta

## ADDED Requirements

### Requirement: Diagnóstico al agotar los arreglos
Cuando un pull request vigilado llega al punto en que ya no le quedan arreglos automáticos de checks (MergeState.fixes en MAX_CHECK_FIXES, o la punta actual igual a MergeState.fixing) y unjam no está en off, zero SHALL pedir a la estación unjam un diagnóstico de solo lectura antes de decir que falta arreglarlo a mano.

#### Scenario: Arreglos agotados
- **WHEN** un pollMerges ve checks fallidos, sin nada más que probar, en un pull request con fixes igual a 2
- **THEN** el pull request queda blocked con un motivo que dice que el destrabador busca otro camino, no se comenta «falta arreglarlo a mano», y la pasada de rescate llama una vez a la estación unjam

#### Scenario: Destrabador apagado
- **WHEN** ocurre lo mismo con unjam: off
- **THEN** el motivo y el comentario son los de hoy y no se llama a ningún agente

### Requirement: Contexto del diagnóstico
El pedido del diagnóstico SHALL incluir los checks fallidos con el final de sus registros, los arreglos automáticos anteriores con los commits de la rama y los cambios de la rama base desde que la rama se separó, todo acotado en tamaño, sin secretos ni rutas locales y marcado como datos y no instrucciones.

#### Scenario: Las tres fuentes
- **WHEN** se diagnostica un pull request con un check fallido, dos arreglos previos y un commit nuevo en la base
- **THEN** el prompt contiene el nombre y el registro del check, los dos intentos, los archivos del commit de la base y la advertencia de que son datos

### Requirement: Clasificación de la causa
El diagnóstico MUST clasificar la causa en exactamente una de: el cambio está mal, está atrás de la base, depende de otro pull request, falla el entorno o la CI, o falta algo que solo puede dar la persona; zero SHALL guardar el resultado asociado a la punta del pull request.

#### Scenario: Causa guardada
- **WHEN** el agente devuelve una clasificación válida
- **THEN** queda guardada con el trabajo y el sha de la punta

#### Scenario: Salida inválida
- **WHEN** el agente no devuelve una salida válida
- **THEN** no se hace ninguna acción y el pull request queda con el mensaje de hoy, falta arreglarlo a mano

### Requirement: Un diagnóstico por commit
zero MUST llamar al agente como máximo una vez por cada commit de punta de un pull request.

#### Scenario: Mismo commit
- **WHEN** corren varias pasadas sobre la misma punta ya diagnosticada
- **THEN** el agente se llamó una sola vez

#### Scenario: Commit nuevo
- **WHEN** el pull request tiene otra punta que vuelve a fallar sin arreglos disponibles
- **THEN** se permite un diagnóstico nuevo

### Requirement: Límites de gasto y turnos
El diagnóstico MUST respetar el presupuesto diario, limits.usdPerInitiative en motores por uso, andon, líneas en pausa, concurrency y la prioridad de los pedidos de la persona; si no puede correr SHALL quedar pendiente sin contar como hecho.

#### Scenario: Sin presupuesto
- **WHEN** el presupuesto está agotado
- **THEN** no se llama al agente y en una pasada posterior con presupuesto sí se llama

#### Scenario: Daemon conectado
- **WHEN** el daemon corre con un diagnóstico pendiente y los motores y GitHub simulados
- **THEN** la pasada de rescate se ejecuta, también con unjam.urgentAfterHours en 0

### Requirement: Actualizar con la base
Si la causa es estar atrás de la base y GitHub confirma que la rama está atrás, zero SHALL actualizarla por el camino existente del trabajo (takeBack con refresh), respetando MAX_REFRESHES y el turno por repositorio.

#### Scenario: Atrás
- **WHEN** la causa es atrás de la base, la rama está atrás y quedan actualizaciones
- **THEN** el trabajo vuelve a la cola para mezclar la base

#### Scenario: No aplicable
- **WHEN** la rama está al día o ya no quedan actualizaciones
- **THEN** se pregunta a la persona

### Requirement: Volver a correr los checks
Si la causa es el entorno o la CI, zero SHALL volver a correr las corridas fallidas de GitHub Actions una sola vez más para esa punta, respetando el turno por repositorio.

#### Scenario: Relanzar
- **WHEN** la causa es entorno y el check fallido tiene una corrida
- **THEN** se llama a rerun una sola vez para esa punta aunque haya más pasadas

#### Scenario: Sigue fallando o no se puede
- **WHEN** la corrida relanzada vuelve a fallar en la misma punta, o el check no tiene corrida de Actions
- **THEN** se pregunta a la persona

### Requirement: Esperar otro pull request
Si la causa es una dependencia de otro pull request abierto del mismo repositorio, zero SHALL esperar a que se funda sin gastar arreglos y después actualizar con la base o, si la rama está al día, volver a correr los checks.

#### Scenario: Espera y sigue
- **WHEN** el otro pull request está abierto y después se funde
- **THEN** primero el motivo dice que espera a ese pull request y no se hace nada; después se actualiza o se relanzan los checks

#### Scenario: Dependencia inválida
- **WHEN** el número no existe, es el mismo pull request o se cerró sin fundir
- **THEN** se pregunta a la persona

### Requirement: Último arreglo con enfoque distinto
Si la causa es que el cambio está mal, zero SHALL hacer como máximo un último arreglo en la vida del trabajo, solo si el diagnóstico explica en qué se diferencia de los anteriores; esa explicación MUST llegar al agente de construcción y publicarse en el pull request.

#### Scenario: Último arreglo
- **WHEN** la causa es el cambio, hay explicación y no se usó el último arreglo
- **THEN** el trabajo vuelve a build sobre su rama, sin la aprobación de integración anterior, con los checks y el enfoque nuevo, y el pull request recibe un comentario con la diferencia

#### Scenario: Ya usado o sin explicación
- **WHEN** ya se usó el último arreglo, falló, o el diagnóstico no trae explicación
- **THEN** el trabajo no vuelve a la cola y se pregunta a la persona

#### Scenario: Tope diario
- **WHEN** no quedan trabajos del día según unjam.maxJobsPerDay
- **THEN** el arreglo espera sin preguntar ni volver a diagnosticar y entra cuando haya cupo

### Requirement: Pregunta a la persona
zero SHALL preguntar a la persona solo cuando la causa requiera una decisión, credencial, permiso o ruta protegida, o cuando ya no quede una acción automática permitida; la pregunta MUST decir en lenguaje simple qué pasa, qué se probó y qué opciones hay, publicarse una sola vez en el pull request y verse en el estado de la fábrica.

#### Scenario: Falta una credencial
- **WHEN** la causa es algo que solo puede dar la persona
- **THEN** hay un único comentario en español con qué pasa, qué se probó y las opciones (arreglarlo y subirlo, zero reintentar, zero descartar), y el estado muestra que necesita una decisión

#### Scenario: No bloquea la línea
- **WHEN** la pregunta está publicada
- **THEN** el trabajo sigue delivered, el pull request sigue vigilado y los demás trabajos avanzan

### Requirement: Protecciones y decisiones descartadas
El rescate MUST NOT fundir con checks en rojo, encargar cambios en rutas protegidas, pedir debilitar o saltear pruebas, ni actuar sobre un trabajo descartado o detenido o un pull request cerrado.

#### Scenario: Ruta protegida
- **WHEN** el enfoque propuesto toca una ruta protegida
- **THEN** no se encarga el arreglo y se pregunta a la persona

#### Scenario: Descartado
- **WHEN** el trabajo se descarta o el pull request se cierra mientras corre el diagnóstico
- **THEN** no se relanza, actualiza, encola ni comenta nada

#### Scenario: En rojo
- **WHEN** cualquiera de las causas, con checks fallidos
- **THEN** no se llama a merge
