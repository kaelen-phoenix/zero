# Tasks

## 1. Implementación

- [x] 1.1 En test/docs.test.ts, agregar una función que recorra el esquema y devuelva las rutas de las claves de `FactorySchema.shape`: desenvolver default, prefault, optional y la unión con `z.literal("off")`, bajar por los objetos (no por listas ni diccionarios) y sumar las claves de `CustomEngineSchema.shape`. Importar `CustomEngineSchema` de src/config.js.
- [x] 1.2 En el mismo archivo, sumar un `it.each` sobre README.md y README.es.md que pase a `undocumented` el último segmento de cada ruta y falle mostrando las rutas completas y el nombre del README. Incluir una lista de excepciones `clave → motivo` (vacía si no hace falta), los casos de claves representativas y el de una clave quitada en memoria.
- [x] 1.3 En README.md y README.es.md, agregar al ejemplo de la fábrica `townhall: { recallLimit: 30 }` con su comentario (notas recientes de la memoria de la línea que reciben spec, build y scout; 30 por defecto). No decir que 0 la apaga.
- [x] 1.4 En los dos README, agregar `readArgs: []` al motor `gemini` del ejemplo y explicar en comentarios cuándo se usan `readArgs`, `writeArgs` y `modelArgs`. No inventar banderas de ningún CLI ni afirmar que zero hace cumplir la solo lectura de un CLI propio.
- [x] 1.5 Actualizar la frase de la sección Townhall de ambos README para que nombre spec, build y scout.
- [x] 1.6 Si el test nuevo descubre otra opción sin documentar, documentarla en los dos README.
- [x] 1.7 Agregar la viñeta en docs/agents/core.md y correr `npm run typecheck` y `npm test`.
