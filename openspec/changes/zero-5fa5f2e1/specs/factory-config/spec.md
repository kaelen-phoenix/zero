# Spec Delta

## ADDED Requirements

### Requirement: recallLimit documentado
Los dos README SHALL mostrar en el ejemplo del archivo de la fábrica `townhall: { recallLimit: 30 }`, con un comentario que diga que limita cuántas notas recientes de la memoria de la línea reciben spec, build y scout. La sección Townhall de cada README SHALL nombrar esas tres estaciones.

#### Scenario: El ejemplo de la fábrica
- **WHEN** se lee el primer bloque yaml de la sección del archivo de la fábrica en README.md y en README.es.md
- **THEN** ambos contienen `townhall: { recallLimit: 30 }` con un comentario que nombra spec, build y scout, y el bloque sigue siendo YAML válido

#### Scenario: La sección Townhall
- **WHEN** se lee la sección `## Townhall` de cada README
- **THEN** nombra `spec`, `build` y `scout` como las estaciones que reciben las notas

### Requirement: readArgs documentado
Los dos README SHALL explicar `readArgs` junto a `writeArgs` y `modelArgs` en los motores propios: `readArgs` se agrega al comando en las llamadas sin escritura, `writeArgs` en las que escriben y `modelArgs` cuando se pide un modelo. Los bloques de código de ambos idiomas MUST ser equivalentes.

#### Scenario: Ejemplo de motor propio
- **WHEN** se lee el ejemplo de `engines` del archivo de la fábrica en cada README
- **THEN** el motor `gemini` muestra `readArgs: []`, `writeArgs` y `modelArgs`, y un comentario o el texto contiguo dice cuándo se usa cada uno

#### Scenario: Bloques iguales
- **WHEN** corre el test «has the same code blocks, with identical commands and configuration»
- **THEN** pasa

### Requirement: Ninguna opción global sin documentar
test/docs.test.ts MUST comprobar con la función `undocumented` que cada README documenta las claves de primer nivel de FactorySchema, las claves de sus objetos anidados (a cualquier profundidad, sin entrar en listas ni diccionarios) y las de CustomEngineSchema. El fallo SHALL nombrar la ruta de la clave y el README donde falta.

#### Scenario: Las claves salen del esquema
- **WHEN** el test arma la lista de claves
- **THEN** incluye al menos `townhall`, `townhall.recallLimit`, `limits.reservePercent`, `initiative.window` (dentro de la unión con `off`), `panel.tunnel.hostname` y `readArgs`

#### Scenario: README completos
- **WHEN** corre el test sobre README.md y README.es.md
- **THEN** la lista de claves sin documentar está vacía en los dos

#### Scenario: Falta una clave
- **WHEN** se aplica la misma comprobación a una copia en memoria de un README a la que se le quitaron las menciones de `recallLimit`
- **THEN** el resultado nombra `townhall.recallLimit`, y el mensaje de la aserción del test incluye el nombre del archivo README

#### Scenario: Excepciones con motivo
- **WHEN** una clave interna, que no se completa a mano, no se documenta
- **THEN** solo se la excluye si figura en una lista de excepciones del test con su motivo escrito (la lista puede quedar vacía)

### Requirement: La guía para agentes registra la comprobación
docs/agents/core.md SHALL decir que test/docs.test.ts exige que los dos README documenten las opciones globales del archivo de la fábrica y las de los motores propios.

#### Scenario: Nota en el área
- **WHEN** se lee docs/agents/core.md
- **THEN** hay una viñeta que nombra `test/docs.test.ts`, `FactorySchema` y `CustomEngineSchema`
