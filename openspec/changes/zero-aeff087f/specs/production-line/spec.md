# Spec Delta

## ADDED Requirements

### Requirement: Declarar dependencias al pedir
`zero request` (opción `--despues-de`, repetible y con valores separados por comas) y `zero_request` (parámetro `after`, lista de textos) SHALL aceptar como dependencias ids de trabajos, `#N` o URLs de pull requests del repositorio de GitHub de la línea, y guardarlas con el trabajo sin repetidos.

#### Scenario: Trabajo y pull request
- **WHEN** se pide con `--despues-de <id existente> --despues-de "#12"` y el PR 12 existe
- **THEN** el trabajo queda `queued` con las dos dependencias guardadas y la respuesta dice a qué espera

#### Scenario: Desde el chat
- **WHEN** se llama `zero_request` con `after: ["<id existente>"]`
- **THEN** el trabajo creado guarda esa dependencia

#### Scenario: Sin dependencias
- **WHEN** se pide como hasta ahora
- **THEN** el trabajo se crea y arranca igual que antes

### Requirement: Rechazar dependencias inválidas
El pedido MUST rechazarse sin crear ningún trabajo, con un mensaje en español, cuando una dependencia no existe, tiene un formato desconocido, es de otro repositorio, es un pull request cuya base no es la rama base de la línea, no se puede comprobar en GitHub, o la línea del pedido no está en esta máquina.

#### Scenario: Trabajo inexistente
- **WHEN** se pide con `--despues-de ffffffff` y no hay tal trabajo
- **THEN** falla nombrando la dependencia y no se crea ningún trabajo

#### Scenario: Pull request inexistente
- **WHEN** GitHub responde 404 para `#999`
- **THEN** falla y no se crea ningún trabajo

#### Scenario: Sin acceso a GitHub
- **WHEN** se pide con `#12` sin token o la línea no tiene repositorio de GitHub
- **THEN** falla explicando que no puede comprobar el pull request

#### Scenario: Línea de otra máquina
- **WHEN** se piden dependencias para una línea publicada que no está aquí
- **THEN** falla y no se anota nada en la bandeja de salida

### Requirement: Rechazar ciclos
La validación de dependencias MUST rechazar un trabajo que dependa de sí mismo, directa o indirectamente a través de las dependencias de otros trabajos.

#### Scenario: Ciclo indirecto
- **WHEN** la función de validación recibe A después de B, con B después de C y C después de A
- **THEN** devuelve un error que nombra el ciclo

#### Scenario: Rombo sin ciclo
- **WHEN** D depende de B y C, y ambos dependen de A
- **THEN** se acepta

### Requirement: No empezar antes de tiempo
Un trabajo que todavía no empezó y tiene dependencias sin cumplir ni dispensadas MUST quedar `queued` sin que el daemon lo arranque; una vez que empezó, sus dependencias SHALL NOT volver a retenerlo.

#### Scenario: Dependencia sin terminar
- **WHEN** el daemon corre con la línea libre y la dependencia está en cola, corriendo o esperando respuesta
- **THEN** el dependiente no arranca

#### Scenario: Entregada pero sin fundir
- **WHEN** la dependencia está `delivered` con un pull request abierto
- **THEN** el dependiente sigue en cola

#### Scenario: Volver a la cola
- **WHEN** un trabajo que ya empezó vuelve a la cola para actualizar su pull request
- **THEN** arranca sin esperar dependencias

### Requirement: Cuándo una dependencia está cumplida
Una dependencia SHALL darse por cumplida solo cuando su trabajo está fundido en la rama base: pull request fundido en la rama base de su línea (fundido por zero o por una persona, con o sin `autoMerge`), entrega `merge` con commit, rama de entrega `branch` ya contenida en la base, o trabajo que la fábrica cerró porque sus cambios ya están en la base; si es de la misma línea, además la base desde la que arrancará el dependiente MUST contener esos cambios.

#### Scenario: Fundido a mano sin autoMerge
- **WHEN** una persona funde en GitHub el pull request de la dependencia en una línea sin `autoMerge` y corre el pase del daemon
- **THEN** la dependencia queda cumplida y el dependiente arranca

#### Scenario: Rama entregada
- **WHEN** una dependencia `branch` se funde localmente en la rama base
- **THEN** queda cumplida; antes de eso, no

#### Scenario: Base local atrasada
- **WHEN** el PR está fundido en GitHub pero la base desde la que arrancaría el dependiente no contiene el commit
- **THEN** sigue en cola y el estado dice que falta actualizar la base

#### Scenario: Varias dependencias
- **WHEN** una de dos dependencias está fundida y la otra no
- **THEN** no arranca

#### Scenario: Cableado del daemon
- **WHEN** un daemon en modo `once`, con un `merges` falso que informa el PR fundido, procesa un dependiente
- **THEN** lo arranca

### Requirement: Las retenidas no frenan la cola
Un trabajo retenido por dependencias MUST NOT contar para que otro trabajo espere su turno ni ocupar la línea o la concurrencia.

#### Scenario: Dependencia de baja prioridad
- **WHEN** un trabajo `media` depende de uno `baja` en cola
- **THEN** el `baja` arranca y no hay bloqueo mutuo

#### Scenario: Otro trabajo de la línea
- **WHEN** hay un trabajo retenido más viejo y otro sin dependencias en la misma línea
- **THEN** arranca el que no tiene dependencias

### Requirement: Dependencia rota: preguntar
Cuando una dependencia falla, se descarta, se detiene, desaparece o su pull request se cierra sin fundir, el dependiente MUST pasar a `waiting` con una consulta que la nombra y pregunta si sigue o se cancela, en cualquier nivel de autonomía, con respuesta por defecto `reject`.

#### Scenario: Dependencia fallida
- **WHEN** la dependencia termina `failed` y corre el pase
- **THEN** el dependiente queda `waiting` con una consulta de tipo `dependency` y `onTimeout: reject`

#### Scenario: PR cerrado sin fundir
- **WHEN** GitHub informa el pull request cerrado y no fundido
- **THEN** se hace la misma consulta

#### Scenario: Sigue
- **WHEN** se aprueba la consulta
- **THEN** esa dependencia queda dispensada, el trabajo vuelve a `queued` y sigue esperando a las demás

#### Scenario: Cancela
- **WHEN** se rechaza o vence
- **THEN** el trabajo termina `stopped` por `finalizeJob` sin haber empezado

#### Scenario: Se arregla sola
- **WHEN** con la consulta abierta la dependencia se reintenta o queda cumplida
- **THEN** la consulta se retira y el trabajo vuelve a `queued`

### Requirement: Vale con la fábrica distribuida
Con `distributed`, un trabajo con dependencias sin cumplir MUST NOT publicarse en la cola compartida, de modo que ninguna otra máquina (tampoco de una versión anterior) lo pueda tomar; una vez cumplidas o dispensadas SHALL publicarse como cualquier otro.

#### Scenario: Retenido
- **WHEN** corre el pase de coordinación con un dependiente sin cumplir
- **THEN** no existe `queue/<id>` y otra máquina no lo importa

#### Scenario: Liberado
- **WHEN** las dependencias quedan cumplidas y corre el pase
- **THEN** se publica `queue/<id>`

### Requirement: Dependencias terminadas en otra máquina
El registro de cierre de un trabajo SHALL incluir la URL del pull request y el commit de su entrega cuando los tiene, y la máquina que espera MUST usarlos para comprobar que se fundió; sin esos datos SHALL seguir esperando y decirlo, nunca darlo por cumplido.

#### Scenario: Entregado en B y fundido
- **WHEN** la máquina B entrega la dependencia con un PR, se funde y corre el pase en A
- **THEN** A la da por cumplida

#### Scenario: Entregado en B sin fundir
- **WHEN** el PR sigue abierto
- **THEN** A sigue esperando

#### Scenario: Registro sin datos
- **WHEN** el registro de cierre dice `delivered` sin URL ni commit
- **THEN** A sigue esperando y el estado dice que no puede comprobarlo

#### Scenario: Retomado por otra máquina
- **WHEN** la copia local de la dependencia terminó porque otra máquina la retomó
- **THEN** se juzga por el registro de cierre de esa máquina y no se consulta como rota mientras siga en curso

### Requirement: Mostrar la espera
`zero status`, `zero status <trabajo>`, `zero_status` y el panel (resumen y página del trabajo) SHALL mostrar un trabajo retenido como «en cola, espera a X», nombrando cada dependencia pendiente por id de trabajo o `#N`.

#### Scenario: Estado general y detalle
- **WHEN** hay un trabajo que espera a `a1b2c3d4` y `#12`
- **THEN** los textos de estado general y de detalle contienen «espera a» con ambos

#### Scenario: Panel
- **WHEN** se pide el resumen y la página de ese trabajo
- **THEN** el HTML contiene «espera a»

#### Scenario: Cumplida
- **WHEN** una de las dos se cumple
- **THEN** solo se nombra la pendiente

### Requirement: Documentación (aeff087f)
`README.md` y `README.es.md` SHALL documentar `--despues-de`, el parámetro del chat, qué significa fundido, la consulta por dependencia rota y el comportamiento distribuido, y `docs/agents/production-line.md` SHALL describir el mecanismo.

#### Scenario: README en los dos idiomas
- **WHEN** corren `test/docs.test.ts` y `test/wording.test.ts`
- **THEN** pasan y ambos README contienen `--despues-de`
