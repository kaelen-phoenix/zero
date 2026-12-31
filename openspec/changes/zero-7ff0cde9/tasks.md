# Tasks

## 1. Implementación

- [x] 1.1 En src/public-text.ts, extraer de `dropPaths` la búsqueda de la primera ruta o marca (los patrones de `OTHER_PATHS` más `LOCAL_PATH`) a un ayudante que devuelva su posición, sin cambiar los patrones.
- [x] 1.2 En `dropPaths`, por línea: si la cantidad de comillas invertidas es impar o hay dos o más seguidas, aplicar el corte actual a toda la línea. Si no, separar por comilla invertida: los tramos impares son el contenido de un par y, si tienen ruta o marca, se reemplazan enteros por `LOCAL_PATH`; en los tramos pares (fuera de comillas), la primera ruta o marca corta la línea hasta el final, incluidos los pares que siguen. Actualizar el comentario de la función, en inglés.
- [x] 1.3 En test/public-text.test.ts, agregar los casos de la especificación con igualdad exacta de `text` y `removed`: ruta web, dos rutas, comando, rutas con espacios (Windows, home, file://, repositorio y carpeta hermana), ruta fuera de un par, comillas sin cerrar, comilla suelta, comillas dobles y segunda pasada. No modificar los casos existentes.
- [x] 1.4 En test/learning.test.ts, agregar el caso de `renderLearning` que conserva la oración y sumar la línea con fetch(`/api/users`) a los casos de código rechazado.
- [x] 1.5 Documentar el comportamiento en docs/agents/core.md, en inglés, junto a la explicación de `redact` y `publicText`, usando la palabra `backticks`, y agregar en test/docs.test.ts, o donde ya se compruebe ese archivo, la verificación de esos textos.
- [ ] 1.6 Correr `npm run typecheck`, `npm test` y `npx openspec validate --all`.
