# Spec Delta

## Purpose

El panel y las tareas periódicas de la fábrica van a dejar de releer todo el historial para mostrar o buscar unas pocas cosas. La lista «Pedidos» va a leer como máximo los 200 trabajos que muestra (cuando la fábrica tiene una sola máquina), el registro de invitados va a leer solo la página que se ve, y las búsquedas internas por prefijo van a usar el índice de la base. En pantalla no cambia nada: mismos datos, mismo orden y mismos enlaces. La base existente suma un índice nuevo sola, la primera vez que se abre, sin tocar los datos. No se midieron tiempos: la mejora es que el trabajo deja de crecer con el historial.

## ADDED Requirements

### Requirement: Key prefix lookup keeps its result
`Store.kvWithPrefix(prefix)` SHALL devolver exactamente las entradas cuya clave empieza literalmente con `prefix`, en orden ascendente de clave (orden binario de SQLite), sin tratar ningún carácter como comodín; con el prefijo vacío SHALL devolver todas las entradas.

#### Scenario: Comodines literales
- **WHEN** existen las claves `a%b:1`, `axb:1`, `a_b:1` e `issue:o/r#1`, `issue:o/r#12`, `issue:o/r2#1`, y se busca por `a%b:`, `a_b:` e `issue:o/r#`
- **THEN** cada búsqueda devuelve solo las claves que empiezan literalmente con ese texto, en orden ascendente

#### Scenario: Claves vecinas
- **WHEN** existen `train`, `train:`, `train:a`, `train:zzz`, `train;`, `train;a` y `trainer:1`, y se busca por `train:`
- **THEN** devuelve `train:`, `train:a` y `train:zzz`, y ninguna otra

#### Scenario: Caracteres no ASCII
- **WHEN** hay claves con los prefijos `ñandú:`, `línea-é`, `😀:` y otras que terminan en U+D7FF o U+10FFFF, junto con claves vecinas que no los comparten, y se busca por cada prefijo
- **THEN** cada búsqueda devuelve todas las claves con ese prefijo, también las que siguen con caracteres de fuera del plano básico, y ninguna vecina

#### Scenario: Prefijo vacío
- **WHEN** se llama a `kvWithPrefix("")` con varias entradas guardadas
- **THEN** devuelve todas, en orden ascendente de clave

### Requirement: Key prefix lookup uses the primary key index
Con un prefijo no vacío, la consulta que ejecuta `Store.kvWithPrefix` MUST acotar la búsqueda con el índice de la clave primaria de `kv` en vez de recorrer la tabla o el índice completos.

#### Scenario: Plan de consulta
- **WHEN** se captura el SQL que `kvWithPrefix("train:")` prepara y se le pide a SQLite su EXPLAIN QUERY PLAN con los mismos parámetros
- **THEN** el plan dice SEARCH sobre `kv` con su índice de clave primaria y un rango de `key`, sin SCAN ni TEMP B-TREE

### Requirement: Newest jobs read with a limit
El almacén SHALL ofrecer una lectura de trabajos del más nuevo al más viejo (`created_at` descendente y, con fechas iguales, el último insertado primero), con filtros opcionales por línea y estados, cuyo límite se aplica en SQL.

#### Scenario: Mismo resultado que la lectura completa
- **WHEN** hay más de 200 trabajos de dos líneas y varios estados, algunos con la misma `created_at` y otros insertados con una fecha anterior, y se piden 200 con cada combinación de línea y estados
- **THEN** el resultado es igual a `listJobs` con el mismo filtro y `limit: -1`, invertido y cortado en 200

### Requirement: Newest jobs read uses the creation date index
La base SHALL tener un índice de `jobs` por `created_at`, creado también al abrir una base existente, y la lectura de los más nuevos MUST recorrerlo sin ordenar aparte cuando no se filtra por estado o cuando los estados pedidos incluyen alguno final.

#### Scenario: Plan sin filtro, por línea y de terminados
- **WHEN** se captura el SQL de la lectura sin filtros, solo con línea, con los estados `delivered`, `failed` y `stopped`, y con esos estados más una línea, y se pide su EXPLAIN QUERY PLAN
- **THEN** en los cuatro casos el plan usa `jobs_created` y no contiene TEMP B-TREE

#### Scenario: Base existente
- **WHEN** se abre dos veces una base con trabajos a la que se le quitó el índice `jobs_created`
- **THEN** el índice queda creado una sola vez y los trabajos siguen iguales

### Requirement: Requests list reads only what it shows
Cuando `factoryView` no aplica (fábrica de una sola máquina), `requestsView` SHALL obtener del almacén como máximo `REQUESTS_VIEW_MAX` trabajos, sin leer el historial completo, y SHALL mostrar las mismas filas y el mismo orden que antes.

#### Scenario: Más de 200 pedidos
- **WHEN** hay 450 trabajos de dos líneas con estados mezclados y fechas repetidas, y se pide la vista sin filtros, por línea, por cada `estado` y con ambos filtros
- **THEN** cada vista trae los primeros 200 (o menos, si no hay tantos) de los trabajos que cumplen el filtro, del más nuevo al más viejo, con `away` vacío

#### Scenario: Sin lectura completa
- **WHEN** se llama a `requestsView` en una fábrica de una sola máquina con más de 200 trabajos, espiando el almacén
- **THEN** no se llama a `listJobs` con `limit: -1` y la lectura de trabajos devuelve 200 filas como máximo

### Requirement: Requests list with several machines is unchanged
Cuando la fábrica tiene trabajos u otras máquinas que unir, `requestsView` SHALL seguir armando la lista con la unión completa de `factoryView`, con los mismos filtros, orden y límite conjunto de 200 que antes.

#### Scenario: Unión con otra máquina
- **WHEN** otra máquina publicó un trabajo anterior a algunos de los locales y se pide la vista sin filtros y con filtros
- **THEN** el trabajo ajeno aparece en `away` cuando cumple el filtro, los locales en `rows` con su máquina, y entre ambos no pasan de 200

### Requirement: Guest events read by page
`Store.listGuestEvents` SHALL aceptar `before` (solo eventos con `seq` menor) y `limit` (máximo de filas, aplicado en SQL), combinables con el filtro por invitados; sin ellos SHALL devolver el registro completo, del más nuevo al más viejo, como hoy.

#### Scenario: Antes y límite
- **WHEN** hay eventos de dos invitados y se pide con `before`, con `limit`, con ambos y con ambos más el id de un invitado
- **THEN** devuelve los eventos más nuevos que cumplen todo lo pedido, sin incluir el de `seq` igual a `before` y sin pasar de `limit`

#### Scenario: Registro completo
- **WHEN** hay más de 201 eventos y se llama a `guestLog` sin nombre y con el nombre de un invitado
- **THEN** devuelve todos los eventos que corresponden, sin límite

### Requirement: Guests section reads one page
`guestsView` SHALL pedir al almacén como máximo 201 eventos, mostrar hasta 200 y definir `older` solo cuando existe un evento anterior al último mostrado.

#### Scenario: Borde exacto de 200
- **WHEN** hay exactamente 200 eventos
- **THEN** `log` trae los 200 y `older` no está definido

#### Scenario: Un evento más que la página
- **WHEN** hay 201 eventos y luego se pide la página siguiente con el `older` recibido
- **THEN** la primera página trae 200 y `older` es el `seq` del último mostrado; la segunda trae el evento restante, sin repetir ninguno y sin `older`

#### Scenario: Última página completa
- **WHEN** hay 400 eventos y se pide la segunda página con el `older` de la primera
- **THEN** trae los 200 restantes y `older` no está definido

#### Scenario: Lectura acotada
- **WHEN** hay 450 eventos y se llama a `guestsView` espiando el almacén
- **THEN** `listGuestEvents` se llama con un límite de 201 y devuelve 201 filas como máximo

#### Scenario: Parámetro inválido
- **WHEN** se abre `/guests?antes=cualquiera` o `/guests?antes=Infinity`
- **THEN** se muestra la página más nueva

### Requirement: Bounded reads are documented
La documentación de las áreas MUST describir las lecturas acotadas: `docs/agents/core.md` la búsqueda por prefijo por rango y la lectura de los trabajos más nuevos, y `docs/agents/panel.md` cómo las usan «Pedidos» y el registro de invitados.

#### Scenario: Documentación presente
- **WHEN** se leen los dos archivos
- **THEN** `docs/agents/core.md` nombra `kvWithPrefix` y la lectura nueva de trabajos, y `docs/agents/panel.md` nombra esa lectura y el límite de `listGuestEvents`
