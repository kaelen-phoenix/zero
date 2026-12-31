# Spec Delta

## ADDED Requirements

### Requirement: Ruta entre comillas invertidas en un texto público
En una línea con comillas invertidas simples emparejadas, `publicText` MUST reemplazar por `(ruta local)` el contenido completo de cada par que contenga una ruta local o la marca `(ruta local)` que dejó `reportText`, conservar las dos comillas y seguir leyendo el resto de la línea.

#### Scenario: Una ruta web conserva la oración
- **WHEN** `publicText` recibe "La ruta `/api/orders` devuelve 404 si no hay pedido"
- **THEN** el texto es exactamente "La ruta `(ruta local)` devuelve 404 si no hay pedido" y `removed` es true

#### Scenario: Dos rutas en la misma línea
- **WHEN** `publicText` recibe "Entre `/api/orders` y `/opt/app/x` hay un `README.md` más"
- **THEN** el texto es exactamente "Entre `(ruta local)` y `(ruta local)` hay un `README.md` más" y `removed` es true

#### Scenario: Rutas con espacios sin restos
- **WHEN** `publicText` recibe, entre comillas invertidas y dentro de "Mirá … y seguí", cada una de: `C:\Program Files\zero\x`, `/home/ana maria/obra/x`, `file:///home/ana maria/obra/x`, una carpeta con espacios dentro del repositorio de una línea cuya propia ruta tiene espacios, y una carpeta hermana de ese repositorio
- **THEN** cada texto es exactamente "Mirá `(ruta local)` y seguí" y `removed` es true

#### Scenario: Ruta dentro de un comando
- **WHEN** `publicText` recibe "Corré `cat /opt/mi app/x` y seguí"
- **THEN** el texto es exactamente "Corré `(ruta local)` y seguí"

### Requirement: Corte hasta el final fuera de un par
`publicText` MUST cortar la línea desde la primera ruta local hasta el final, como hasta ahora, cuando esa ruta está fuera de un par de comillas invertidas o cuando la línea tiene una cantidad impar de comillas invertidas o dos o más seguidas.

#### Scenario: Ruta fuera de comillas después de un par
- **WHEN** `publicText` recibe "Entre `/api/orders` y /opt/mi app/x queda `algo` más"
- **THEN** el texto es exactamente "Entre `(ruta local)` y (ruta local)" y `removed` es true

#### Scenario: Comillas sin cerrar
- **WHEN** `publicText` recibe "Mirá `/home/ana maria/obra/x y seguí"
- **THEN** el texto es exactamente "Mirá `(ruta local)" y `removed` es true

#### Scenario: Comilla suelta junto a un par
- **WHEN** `publicText` recibe "Una ` suelta y `/opt/mi app/obra` y seguí"
- **THEN** el texto es exactamente "Una ` suelta y `(ruta local)" y `removed` es true

#### Scenario: Comillas dobles
- **WHEN** `publicText` recibe "Mirá ``/opt/mi app/obra`` y seguí"
- **THEN** el texto es exactamente "Mirá ``(ruta local)" y `removed` es true

### Requirement: Resultado estable al limpiar dos veces
Volver a pasar por `publicText` un texto cuyas rutas entre comillas ya fueron reemplazadas MUST devolver el mismo texto, porque «Para aprender» limpia cada texto dos veces.

#### Scenario: Segunda pasada
- **WHEN** se aplica `publicText` al texto que devolvió para "La ruta `/api/orders` devuelve 404 si no hay pedido"
- **THEN** el texto no cambia y `removed` es false

#### Scenario: Para aprender conserva la oración
- **WHEN** `renderLearning` recibe una parte cuya explicación es "La ruta `/api/orders` devuelve 404 si no hay pedido"
- **THEN** la sección contiene "La ruta `(ruta local)` devuelve 404 si no hay pedido" y no contiene "/api/orders"

### Requirement: Código con rutas en Para aprender
Un ejemplo de código con una ruta entre comillas invertidas MUST seguir descartándose en `checkLearning`, porque `removed` sigue en true.

#### Scenario: Plantilla con una ruta web
- **WHEN** las líneas elegidas como concepto incluyen "const r = await fetch(`/api/users`);"
- **THEN** `concept` es undefined y `problems` nombra ese rango como imposible de publicar entero

### Requirement: Documentación del filtro
docs/agents/core.md MUST describir cómo `publicText` trata una ruta dentro de un par de comillas invertidas y una ruta fuera de él.

#### Scenario: Documentación del área
- **WHEN** se lee docs/agents/core.md
- **THEN** contiene `src/public-text.ts`, `(ruta local)` y la palabra `backticks` en la explicación del filtro
