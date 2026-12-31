# Tasks

## 1. Implementación

- [x] 1.1 En test/rescue.test.ts, dar a `exhausted()` una forma de mezclar origin/main en la rama antes del diagnóstico (con git real, subiendo la rama y usando la punta nueva en `head`, `MergeState.rerun` y el `headSha` del pull request falso). Agregar la prueba que comprueba, por sección del prompt, que `migrations-007.sql` aparece en los cambios de la base y no entre los commits de la rama; tiene que fallar con el código actual.
- [x] 1.2 En `branchHistory` (src/line/unjam.ts), reemplazar `git merge-base head origin/<base>` por el punto original de separación: el primer padre del commit propio más viejo siguiendo la cadena de primeros padres (`git rev-list --first-parent origin/<base>..head`; la exclusión de la base debe seguir todos los padres). Sin commits propios, conservar el merge-base actual; si git no puede determinar el punto (sin ancestro o commit raíz), dejar `(unknown)`.
- [x] 1.3 En la misma función, listar los commits de la rama como `origin/<base>..head` y los de la base como `<separación>..origin/<base>`, con los mismos topes (`RESCUE_COMMITS`, `RESCUE_BASE_CHARS`) y el mismo formato.
- [x] 1.4 Agregar en test/rescue.test.ts los casos de dos mezclas con commits y mensajes ajenos a la fábrica, y el de los topes de tamaño; conservar la prueba existente de base sin mezclar.
- [x] 1.5 Actualizar el punto del rescate en docs/agents/auto-merge.md: los cambios de la base se cuentan desde la separación original de la rama, aunque la base ya esté mezclada.
- [x] 1.6 Correr `npm run typecheck`, `npm test` y `npx openspec validate --all`.
