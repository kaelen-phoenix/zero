# Tasks

## 1. Etapa 1: Detectar y traer las referencias

- [x] 1.1 Crear `src/line/job-refs.ts` con la detección pura: PR en sus formas, solo del repositorio de la línea; ramas por coincidencia de palabra; menciones explícitas con la exclusión de creación; palabra `fork`.
- [x] 1.2 Resolver y traer: `git ls-remote --heads <remoto>` con respaldo en ramas locales, API de PR (agregar `title?` a `PullRequestState` y a `githubMerges`), 404 como inexistente, fetch con `--no-tags` a `refs/zero/refs/<trabajo>/{pr,branch}/`, nombres validados con `check-ref-format`, máximo 10 referencias, lista guardada en kv.
- [x] 1.3 En `openCloneCopy` (`src/workspace.ts`), traer esas referencias del repositorio de la línea al clon.
- [x] 1.4 Tests con un remoto bare temporal (incluido `refs/pull/N/head`) y GitHub falso: detección, copia worktree y copia de la caja.

## 2. Etapa 2: Usarlas en la línea

- [x] 2.1 En `runJob` (`src/line/runner.ts`), antes de `prepareWorkCopy` y su setup, resolver las referencias (saltando los trabajos con origen `pull-request`); reusar la lista guardada al reanudar.
- [x] 2.2 Fallar antes de cualquier agente por inexistentes, ilegibles o forks no pedidos según el origen; dejar pasar los cortes pasajeros al reintento de red que ya existe.
- [x] 2.3 Agregar el bloque de referencias (dato, no instrucciones; textos saneados) a los prompts de spec y build.
- [x] 2.4 Inyectar la fábrica de la API de PR en `RunnerDeps` y cablearla donde se arman las dependencias, con el mismo token que usa la línea.
- [x] 2.5 Borrar las referencias y la clave kv en `finalizeJob`.
- [x] 2.6 Tests en el runner con agentes falsos.

## 3. Etapa 3: Camino de actualizar-pr y documentación

- [ ] 3.1 Extraer de `adoptPullRequest` (`src/app.ts`) las comprobaciones y la preparación (rama local, respaldo, spec, marca `prRefreshKey`, entrega) a un módulo de `src/line/`, aplicable a un trabajo existente; `actualizar-pr` y `zero tren` se comportan igual que hoy.
- [ ] 3.2 En `runJob`, antes de crear la copia, convertir los pedidos sin origen que solo piden actualizar o destrabar un PR; permitir en el store cambiar `source` si hace falta; los rechazos hacen fallar el trabajo.
- [ ] 3.3 Tests de la conversión, del pedido con algo más y del rechazo.
- [ ] 3.4 Documentar en `README.md`, `README.es.md` (misma estructura y bloques de código) y `docs/agents/production-line.md`; correr typecheck, tests y `npx openspec validate --all`.
