# Tasks

## 1. Etapa 1: Configuración y reglas de separación

- [x] 1.1 Agregar `migrations` al LineSchema de src/config.ts (deliver `first`, paths, alongside, applied) con la validación de `integrate: pull-request` y tests en test/config.test.ts
- [x] 1.2 Crear src/line/migration-split.ts: cuándo separar y qué archivos van en cada parte
- [x] 1.3 En el mismo módulo, clasificar migraciones SQL con la lista permitida (quitando comentarios y literales; lo no reconocido pregunta) y reconocer en un log el objeto faltante que la migración agrega; con tests

## 2. Etapa 2: Primer pull request

- [x] 2.1 En src/line/runner.ts, antes de integrar, preguntar cuando la migración no es segura, con un tipo de pregunta nuevo (store, answer.ts, QUESTION_KINDS de coord/protocol.ts, WAITING_AT de app.ts) y `onTimeout: reject`
- [x] 2.2 Armar la rama `zero/<id>-migracion` desde la base en la copia de trabajo, correr verifyChange sobre ella con el shell del trabajo, publicarla, abrir el pull request con referencia sin cierre y guardar el registro en kv
- [x] 2.3 Dejar el trabajo en cola retenido: runJob no hace nada, activeJobs y la cola del daemon lo excluyen, y el estado y el panel muestran qué espera; con tests de runner y de cola

## 3. Etapa 3: Espera, confirmación y segundo pull request

- [x] 3.1 Agregar la pasada que sigue el primer pull request: fusión con autoMerge y head fijado, actualización cuando está atrasado, workflows sobre el commit de la fusión, plazos y preguntas ante fallas, respetando la cuota de GitHub y el aviso al issue
- [x] 3.2 Conectar la pasada en src/daemon.ts aunque ninguna línea tenga autoMerge, con un test del daemon
- [x] 3.3 Al liberar el trabajo, traer la base a la rama, retomar en verify y revisiones y abrir el segundo pull request sin volver a separar; con tests

## 4. Etapa 4: Diagnóstico de un pull request ya abierto

- [x] 4.1 En fixChecks de src/line/automerge.ts, con la opción prendida, reconocer la falla por migración sin aplicar antes de contar un arreglo, comentar una vez la propuesta de separar y dejar el motivo en el estado; con tests en test/automerge*.test.ts

## 5. Etapa 5: Documentación

- [ ] 5.1 Documentar la opción en docs/agents/production-line.md y docs/agents/auto-merge.md
- [ ] 5.2 Agregarla a README.md y README.es.md con la misma estructura y los mismos bloques de código, y correr typecheck, tests y `openspec validate --all`
