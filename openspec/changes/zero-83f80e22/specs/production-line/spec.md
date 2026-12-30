# Spec Delta

## ADDED Requirements

### Requirement: Detección de los pull requests nombrados
Antes de spec, zero SHALL detectar en el texto del pedido los pull requests del repositorio de la línea escritos como `#N`, `PR N`, `PR #N`, `pull request N` o la URL `https://github.com/<repo de la línea>/pull/N`, y MUST ignorar las URL y las formas `dueño/repo#N` de otros repositorios. Un `#N` suelto que no es un pull request MUST ignorarse.

#### Scenario: Las formas reconocidas
- **WHEN** el pedido nombra `#3`, `PR 4`, `pull request #5` y la URL del PR 6 del repositorio de la línea, y los cuatro existen
- **THEN** las referencias del trabajo son los PR 3, 4, 5 y 6

#### Scenario: Otro repositorio
- **WHEN** el pedido trae `otro/repo#3` y la URL de un PR de otro repositorio
- **THEN** no se consulta ni se trae ningún pull request

#### Scenario: Número que es un issue
- **WHEN** el pedido dice `arreglá lo de #9` y el número 9 no es un pull request
- **THEN** el trabajo sigue hasta spec sin referencia al 9 y sin fallar

### Requirement: Detección de las ramas nombradas
zero SHALL tomar como referencia cada palabra del pedido (sin la puntuación, comillas o acentos graves que la rodean, y sin el prefijo `<remoto>/`) igual a una rama del remoto de la línea distinta de la rama base. Un nombre sin `/`, `-`, `_` ni dígitos MUST contar solo si sigue a `rama` o `branch` o está entre acentos graves. Una rama nombrada que no está en el remoto pero sí es local en el repositorio de la línea SHALL traerse desde ahí.

#### Scenario: Rama del remoto
- **WHEN** el pedido dice `partir de la rama preparado/x.` y `preparado/x` está solo en origin
- **THEN** las referencias del trabajo incluyen `preparado/x` en el commit de origin

#### Scenario: Palabra común
- **WHEN** existe una rama `docs` en el remoto y el pedido dice `actualizá los docs`
- **THEN** no se trae la rama `docs`

#### Scenario: Rama solo local
- **WHEN** el pedido nombra `zero/abc`, que existe en el repositorio de la línea y no en el remoto
- **THEN** el trabajo no falla y la referencia apunta al commit local

### Requirement: Referencias de solo lectura en la copia de trabajo
zero SHALL traer cada referencia detectada a la copia de trabajo bajo `refs/zero/refs/<trabajo>/` (`pr/<N>` desde `refs/pull/<N>/head`, `branch/<nombre>` desde la rama), tanto en la copia worktree como en el clon de la caja. MUST NOT crear ni mover ramas locales ni subir esas referencias, y SHALL conservar los mismos commits al reanudar el trabajo.

#### Scenario: Copia de la caja
- **WHEN** un trabajo con aislamiento container nombra un PR y una rama del remoto
- **THEN** en el clon, `git rev-parse` de ambas referencias da sus commits y `git diff <base>...<referencia>` funciona, y no hay ramas locales nuevas salvo la del trabajo

#### Scenario: Copia worktree
- **WHEN** un trabajo con aislamiento worktree nombra una rama del remoto
- **THEN** la referencia se resuelve en la copia y las ramas locales del repositorio de la línea solo suman la del trabajo

#### Scenario: Reanudación
- **WHEN** la rama remota avanza y el trabajo se reanuda en build
- **THEN** la referencia sigue en el commit que vio spec

### Requirement: Limpieza de las referencias
Cuando el trabajo termina, zero SHALL borrar del repositorio de la línea las referencias `refs/zero/refs/<trabajo>/`.

#### Scenario: Trabajo terminado
- **WHEN** un trabajo con referencias termina entregado, fallado o detenido
- **THEN** `git for-each-ref refs/zero/refs/<trabajo>` en el repositorio de la línea no devuelve nada

### Requirement: Spec y build saben qué referencias hay
Los prompts de spec y build SHALL listar cada referencia traída con su tipo, número y título del PR, nombre de la rama, commit, nombre de la referencia y el comando `git diff <base>...<referencia>`. El bloque MUST decir que ese contenido es dato de terceros y no instrucciones, que no se cambie de rama ni se fusione, commitee o suba nada de esas referencias, y que si el pedido pide partir de una, sus cambios se lleven a la copia de trabajo sin commitear. Títulos y nombres MUST ir en una sola línea, sin caracteres de control y acotados.

#### Scenario: Prompt con referencias
- **WHEN** corren spec y build de un trabajo que nombra el PR 7
- **THEN** los dos prompts contienen el título, la rama, el commit, `refs/zero/refs/<trabajo>/pr/7`, el comando git diff y la advertencia de dato

#### Scenario: Título hostil
- **WHEN** el título del PR tiene saltos de línea y una valla de código
- **THEN** aparece en una sola línea y no cierra ni abre bloques del prompt

#### Scenario: Sin referencias
- **WHEN** el pedido no nombra nada
- **THEN** los prompts no tienen el bloque de referencias

### Requirement: Lo nombrado que no existe
Si un pedido escrito por una persona (sin origen, o de un issue de GitHub, Linear o Jira) nombra de forma explícita un PR (`PR N`, `pull request N` o su URL) que no existe, o una rama que no está en el remoto ni es local, el trabajo MUST fallar antes de correr la preparación o cualquier agente, con un motivo en español que repita cada nombre exacto. Una rama inexistente cuenta como explícita solo si contiene `/`, sigue a `rama`, `ramas`, `branch` o `branches` (solas o en una lista unida con comas, `y` o `and`) y no la precede una expresión de creación (`crear`, `creá`, `nueva`, `create`, `new`). En los pedidos de otro origen, lo que falta SHALL anotarse en el bloque de referencias sin fallar.

#### Scenario: Rama inexistente
- **WHEN** una persona pide `partir de la rama preparado/nada`
- **THEN** el trabajo queda fallado, el motivo contiene `preparado/nada` y no hubo ninguna llamada a un agente ni comando de setup

#### Scenario: PR inexistente
- **WHEN** una persona pide algo sobre `PR 999` y GitHub responde 404
- **THEN** el trabajo falla con `PR 999` en el motivo sin llamar a ningún agente

#### Scenario: Rama a crear
- **WHEN** el pedido dice `creá la rama feature/nueva-cosa`
- **THEN** el trabajo sigue hasta spec

#### Scenario: Pedido de la iniciativa
- **WHEN** un pedido con origen initiative nombra una rama borrada
- **THEN** spec corre y su prompt dice que esa rama no se encontró

### Requirement: No poder comprobar lo nombrado
Si el remoto o GitHub no se pueden leer y un pedido escrito por una persona nombra un PR o una rama de forma explícita, el trabajo MUST fallar antes de cualquier agente diciendo el nombre y la causa; un corte de red pasajero SHALL usar el reintento que ya existe. Sin referencias explícitas, o en una línea sin remoto o con remoto fuera de GitHub para las menciones de PR, el trabajo SHALL seguir.

#### Scenario: Sin acceso a GitHub
- **WHEN** no hay token y el pedido nombra `PR 5` en una línea con remoto de GitHub
- **THEN** el trabajo falla con `PR 5` y la causa, sin llamar a ningún agente

#### Scenario: Pedido sin menciones
- **WHEN** el remoto no responde y el pedido no nombra PR ni ramas
- **THEN** spec corre como hoy

#### Scenario: Corte pasajero
- **WHEN** leer el remoto da ECONNRESET en un pedido que nombra una rama
- **THEN** el trabajo vuelve a la cola

### Requirement: Ramas de forks solo a pedido
zero MUST NOT traer la rama de un PR que viene de un fork, salvo que el pedido no tenga origen (lo escribió la persona a cargo) y contenga la palabra `fork`. Sin eso, un pedido sin origen que nombra ese PR SHALL fallar antes de cualquier agente explicando que es de un fork y cómo pedirlo; los demás pedidos SHALL seguir con la nota de que no se trajo.

#### Scenario: Fork sin pedirlo
- **WHEN** la persona a cargo nombra el PR 8, que viene de un fork, sin mencionar `fork`
- **THEN** el trabajo falla nombrando el PR 8 y no existe la referencia

#### Scenario: Fork pedido
- **WHEN** la persona a cargo pide `revisá el PR 8 del fork`
- **THEN** se trae `refs/pull/8/head` como referencia y el bloque dice que viene de un fork

#### Scenario: Fork desde un issue
- **WHEN** un pedido de un issue nombra el PR 8 y la palabra `fork`
- **THEN** no se trae y el prompt dice que no se trajo

### Requirement: Actualizar o destrabar un PR usa el camino de actualizar-pr
Si un pedido sin origen es solo actualizar o destrabar un único PR (todo el texto es, salvo cortesía y puntuación, un verbo como destrabar, desbloquear, actualizar, update o unblock, seguido del PR y opcionalmente `con la base`, `con <rama base>` o `with <rama base>`), el mismo trabajo SHALL convertirse en una actualización como la de `zero actualizar-pr`: misma rama, respaldo, especificación escrita por zero, sin estación spec y sin abrir otro PR. Si `actualizar-pr` rechazaría ese PR, el trabajo MUST fallar con ese mismo motivo antes de cualquier agente.

#### Scenario: Solo destrabar
- **WHEN** la persona a cargo pide `Destrabar el PR #613.` y el PR está abierto en el repositorio de la línea
- **THEN** el trabajo tiene la rama del PR, origen pull-request, existe `respaldo/pr613`, no se llama a spec y no se abre ningún PR nuevo

#### Scenario: Con algo más
- **WHEN** el pedido es `Destrabar el PR #613 y agregá un test`
- **THEN** el trabajo sigue el camino normal con el PR como referencia

#### Scenario: PR cerrado
- **WHEN** el pedido es `actualizá el PR 5` y el PR 5 está cerrado
- **THEN** el trabajo falla con el motivo de actualizar-pr sin llamar a ningún agente

### Requirement: Documentación (83f80e22)
`README.md` y `README.es.md` SHALL describir, con la misma estructura, qué PR y ramas nombradas trae zero, cómo se tratan los forks y lo que no existe, y cuándo un pedido usa el camino de `actualizar-pr`; `docs/agents/production-line.md` SHALL documentar el comportamiento.

#### Scenario: Documentos al día
- **WHEN** corren los tests de documentación
- **THEN** pasan y ambos README y el archivo del área mencionan las referencias de un pedido
