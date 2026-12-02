# Spec Delta

## Purpose

La estación unjam (la que diagnostica qué traba una línea) va a tener reglas escritas para decidir si un test es intermitente. Solo puede llamarlo así si hay pruebas de que el mismo código pasó: otro intento de la misma rama o la rama base. Si el mismo test falla varias veces seguidas, o falla también en la base, lo trata como una regresión del código. Antes de contar las fallas, las agrupa por test y mensaje de error. Además nombra el patrón de la falla (tiempo, estado compartido, orden, red o entorno de la máquina) y manda a la máquina los problemas como EBUSY o carpetas bloqueadas. Cuando propone arreglar un test intermitente, el pedido exige correr ese test varias veces para validarlo, en vez de subir los reintentos a ciegas. Un test comprueba que esas reglas estén en las instrucciones, y la documentación del turno nocturno las describe.

## ADDED Requirements

### Requirement: flaky-test exige evidencia de que el mismo código pasó
La sección «How you diagnose» de agents/unjam.md SHALL permitir `flaky-test` solo cuando hay evidencia de que el mismo código pasó: otro intento de la misma rama o la rama base. Si no la hay, SHALL pedir que `diagnosis` diga que falta esa evidencia.

#### Scenario: criterio de evidencia en el prompt
- **WHEN** un test lee agents/unjam.md
- **THEN** la sección entre '## How you diagnose' y '## Never' menciona `flaky-test` junto con 'same branch' y 'base branch' como evidencia de que el código pasó, y pide decir en `diagnosis` cuando esa evidencia falta

### Requirement: Una racha de fallas es una regresión
agents/unjam.md MUST indicar que una racha de fallas seguidas del mismo test, o una falla que también aparece en la rama base, se clasifica `code` (una regresión) y no `flaky-test`.

#### Scenario: racha como code
- **WHEN** un test lee la sección «How you diagnose» de agents/unjam.md
- **THEN** contiene una regla que menciona fallas 'in a row' (seguidas) del mismo test o en la base y las clasifica como `code`, no como `flaky-test`

### Requirement: Agrupar fallas por firma normalizada
agents/unjam.md SHALL pedir que se agrupen las fallas por test más el mensaje de error, ignorando números, rutas temporales y hashes, antes de contarlas como una sola causa.

#### Scenario: regla de agrupación
- **WHEN** un test lee la sección «How you diagnose» de agents/unjam.md
- **THEN** contiene una regla que agrupa por nombre del test y mensaje de error e ignora 'numbers', 'temporary paths' y 'hashes'

### Requirement: Nombrar el patrón; el entorno de la máquina es machine
agents/unjam.md SHALL pedir que se nombre el patrón de una falla intermitente (tiempo, estado compartido, orden, red o entorno de la máquina) y MUST clasificar como `machine` las fallas del entorno de la máquina, como EBUSY o carpetas bloqueadas.

#### Scenario: patrones y EBUSY
- **WHEN** un test lee la sección «How you diagnose» de agents/unjam.md
- **THEN** menciona timing, shared state, order y network como patrones, y EBUSY junto a `machine`

### Requirement: El fix de un test intermitente se valida repitiéndolo
agents/unjam.md SHALL indicar que el `request` de un `fix` para un test intermitente pide validar el arreglo corriendo ese test varias veces, y MUST NOT proponer subir reintentos o timeouts a ciegas.

#### Scenario: validación repetida
- **WHEN** un test lee la sección «How you diagnose» de agents/unjam.md
- **THEN** contiene una regla para el `request` de un `fix` de `flaky-test` que pide correr el test varias veces y que prohíbe subir reintentos (retries) a ciegas

### Requirement: Documentado en el área del turno nocturno
docs/agents/night-shift.md MUST describir, en lo que dice sobre la estación unjam, los criterios para declarar `flaky-test`: evidencia de que el mismo código pasó, racha de fallas como `code`, agrupación normalizada, patrón nombrado con EBUSY como `machine` y validación repetida del fix.

#### Scenario: docs mencionan los criterios
- **WHEN** un test lee docs/agents/night-shift.md
- **THEN** el texto contiene `flaky-test` y menciona EBUSY
