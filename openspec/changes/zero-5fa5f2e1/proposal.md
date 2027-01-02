# Proposal

## Why

Los dos README (inglés y español) van a explicar dos opciones que hoy no figuran: - `townhall.recallLimit`: cuántas notas recientes de la memoria de la fábrica reciben las estaciones spec, build y scout. Por defecto son 30. - `readArgs`: los argumentos que recibe tu propio programa de agente en las estaciones que solo leen. Además, una prueba automática va a avisar cuando una opción global o de un motor propio quede sin documentar, y va a decir cuál es y en qué README falta. La fábrica sigue funcionando igual que antes.

## What Changes

- Documentar las opciones globales que faltan en los README
- Supuesto: `undocumented` busca por nombre de clave en todo el README, así que un nombre repetido (`name`, `enabled`, `machine`, `remote`, `model`) cuenta como documentado aunque se refiera a otra cosa. Se acepta porque el pedido es reutilizar esa función.
- Supuesto: `version` (primer nivel de la fábrica) pasa solo porque el ejemplo de paquete contiene `version: 1.0.0`. No se completa a mano y no hace falta tocarla.
- Supuesto: Se supone que «objetos anidados» incluye todos los niveles de objetos. Quedan fuera las claves de los elementos de `lines` (ya las cubre el test «line options»), `agents`, `packages` y `archivedLines`.
- Supuesto: Según la búsqueda hecha al especificar, solo faltan `townhall`, `recallLimit` y `readArgs`. Si el test encuentra otras, se documentan en este cambio.
- Supuesto: Hoy `recallLimit: 0` devuelve todas las notas de los últimos 90 días y no ninguna. La documentación no debe prometer otra cosa, porque este cambio no toca el comportamiento.
- Supuesto: spec y build reciben solo lecciones, hallazgos y bloqueos; scout recibe notas de cualquier tipo. El comentario habla de «notas» sin prometer tipos.

## Capabilities

### New Capabilities

### Modified Capabilities
- `factory-config`: Documentar las opciones globales que faltan en los README

## Impact

Generado por zero para el trabajo 5fa5f2e1.
