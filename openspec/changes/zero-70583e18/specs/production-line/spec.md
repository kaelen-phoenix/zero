# Spec Delta

## ADDED Requirements

### Requirement: No fundir una rama atrasada
La fusión automática y el tren MUST NOT fundir un pull request cuya punta no contiene los últimos commits de su rama base (MergeApi.behind); en ese caso SHALL actualizarlo, esperar los checks de la punta nueva y fundirlo solo cuando estén en verde y siga al día.

#### Scenario: Verde y al día
- **WHEN** Un pull request vigilado está en verde, sin conflicto, y behind responde false
- **THEN** Se funde en esa pasada sin volver el trabajo a la cola

#### Scenario: Verde y atrás
- **WHEN** Un pull request vigilado de un trabajo con spec está en verde y behind responde true
- **THEN** No se llama a merge ni a updateBranch; el trabajo queda queued con la marca prRefreshKey de su punta y MergeState.refreshes es 1

#### Scenario: Funde después de los checks nuevos
- **WHEN** El trabajo vuelve entregado con una punta nueva, al día, cuyos checks primero están en curso y después en verde
- **THEN** Mientras están en curso no se funde; en verde se llama a merge con la punta nueva

#### Scenario: No se puede saber si está atrás
- **WHEN** behind lanza un error
- **THEN** No se llama a merge y el pull request queda en espera con ese motivo

### Requirement: La actualización renumera migraciones
La actualización de un pull request atrasado SHALL hacerse volviendo su trabajo a la cola para que runJob mezcle la base, aplique renumberMigrations, corra verify y las revisiones y suba a la misma rama; MUST NOT hacerse solo con updateBranch de GitHub.

#### Scenario: Dos pull requests con la misma migración
- **WHEN** Dos pull requests en verde agregan migrations/0126_a.sql y migrations/0126_b.sql, se funde el primero, y se corren la pasada siguiente y el trabajo del segundo
- **THEN** El segundo no se funde atrasado, su rama queda con la migración 0127 junto a la 0126 de la base, se sube al mismo pull request y se funde cuando sus checks nuevos están en verde

### Requirement: La actualización por checks fallidos usa el mismo camino
Cuando un pull request con checks fallidos está atrás de su base, su trabajo tiene spec y corresponde actualizarlo, unblock SHALL usar la misma vuelta a la cola en lugar de updateBranch.

#### Scenario: Rojo y atrás
- **WHEN** Un pull request de un trabajo con spec tiene un check fallido, sin caída de entorno, y behind responde true
- **THEN** No se llama a updateBranch, el trabajo queda queued con la marca prRefreshKey y refreshes aumenta en 1

### Requirement: De a uno por repositorio
Mientras la actualización de un pull request está en curso (desde que su trabajo vuelve a la cola hasta que los checks de su punta nueva terminan), la fábrica MUST NOT actualizar ni fundir otro pull request del mismo repositorio y SHALL decir a cuál espera; la retención MUST liberarse al fundirse, cerrarse, bloquearse, pasar a borrador o perder el trabajo (failed, stopped o línea pausada), y a lo sumo a las 2 horas.

#### Scenario: El segundo espera
- **WHEN** Dos pull requests en verde de un repositorio están atrás
- **THEN** Solo el primero vuelve a la cola; el segundo queda en espera nombrando la url del primero, también en las pasadas en que el primero está queued o running

#### Scenario: La retención vence
- **WHEN** Pasan más de 2 horas desde que empezó una actualización que no terminó
- **THEN** Otro pull request del repositorio puede actualizarse

### Requirement: Tope de actualizaciones
Las actualizaciones de un pull request SHALL contarse en MergeState.refreshes y MUST NOT pasar de MAX_REFRESHES (3); alcanzado el tope, o si la actualización de esa misma punta falló, el pull request SHALL quedar blocked diciendo el motivo, comentado una sola vez, sin volver a la cola.

#### Scenario: Tope alcanzado
- **WHEN** Un pull request con refreshes igual a 3 está en verde y atrás en varias pasadas
- **THEN** No se funde ni vuelve a la cola, queda blocked con un why que dice que está atrás de la base y que se usaron las 3 actualizaciones, y recibe un solo comentario

#### Scenario: La actualización de la punta falló
- **WHEN** El trabajo vuelve entregado con la misma punta que se intentó actualizar y sigue atrás
- **THEN** Queda blocked diciendo que falló la actualización y no vuelve a la cola para esa punta

### Requirement: Borrador en espera
Un pull request en borrador SHALL quedar en estado waiting con el motivo «en espera porque es borrador» y la fábrica MUST NOT fundirlo, actualizarlo, volver a correr sus checks, comentarlo ni registrar un warning o error por eso en cada pasada.

#### Scenario: Borrador
- **WHEN** pollMerges corre dos veces sobre un pull request abierto con draft true, en verde o en conflicto
- **THEN** No hay llamadas que escriban en GitHub, el trabajo no vuelve a la cola, el estado es waiting con «en espera porque es borrador» y log.warn no se llama

#### Scenario: Deja de ser borrador
- **WHEN** La pasada siguiente lee draft false con checks en verde y al día
- **THEN** Se funde

#### Scenario: zero fusionar sobre un borrador
- **WHEN** mergePullRequest recibe un pull request en borrador
- **THEN** Devuelve merged false con why «en espera porque es borrador» sin llamar a merge

### Requirement: Un borrador no frena el tren
El tren SHALL actuar sobre la primera entrada que no está en borrador, conservando la posición de las que sí lo están; una entrada en borrador MUST NOT impedir que las demás se fundan, se actualicen o relancen sus checks.

#### Scenario: Cabeza en borrador
- **WHEN** La cabeza de un tren es un borrador y la segunda entrada está en verde y al día
- **THEN** La segunda se funde, la primera sigue en el tren en espera por borrador

#### Scenario: El borrador se publica
- **WHEN** La entrada en borrador pasa a draft false
- **THEN** Vuelve a ser la cabeza según su orden

### Requirement: zero fusionar actualiza antes de fundir
Cuando zero fusionar, zero_merge o mergePullRequest recibe un pull request entregado por la fábrica, listo pero atrás de su base, SHALL responder merged false explicando que lo está actualizando, iniciar la actualización (o dejarlo en turno) y fundirlo después, sin otro pedido y aunque la línea no tenga autoMerge, cuando los checks nuevos estén en verde y esté al día. Sin autoMerge ni tren MUST NOT fundir otra punta que la pedida o la que subió su actualización; con cualquier otra, o si la actualización falla, SHALL olvidar el pedido y quedar blocked.

#### Scenario: Alguien empuja después del pedido
- **WHEN** La rama de un pull request pedido recibe un commit que no es el pedido ni el de su actualización, y sus checks quedan en verde
- **THEN** No se funde ni se actualiza, queda blocked diciendo que alguien empujó y se olvida el pedido

#### Scenario: La actualización se rinde
- **WHEN** El trabajo que actualiza un pull request pedido falla o se detiene
- **THEN** El pedido se olvida y el pull request queda blocked

#### Scenario: Línea sin autoMerge
- **WHEN** mergePullRequest recibe un pull request verde y atrasado de una línea sin autoMerge, el trabajo se actualiza y vuelve entregado, y los checks nuevos pasan
- **THEN** La primera respuesta no funde y el trabajo queda queued; una pasada posterior de pollMerges funde la punta nueva

#### Scenario: El pedido falla
- **WHEN** Los checks de la punta nueva fallan en un pull request pedido de una línea sin autoMerge ni tren
- **THEN** Queda blocked con el motivo, se olvida el pedido y no hay comentarios, reruns ni arreglos automáticos

#### Scenario: El demonio lo revisa
- **WHEN** Ninguna línea tiene autoMerge y hay un pull request pedido o un tren pendiente
- **THEN** El demonio ejecuta pollMerges

### Requirement: Pull request ajeno atrasado
zero fusionar sobre un pull request que la fábrica no entregó y que está atrás de su base MUST NOT fundirlo y SHALL indicar que se actualice con zero actualizar-pr <línea> <número>.

#### Scenario: Ajeno y atrás
- **WHEN** mergePullRequest recibe la url de un pull request ajeno, en verde y atrasado
- **THEN** Devuelve merged false con ese comando en why y no escribe nada en GitHub
