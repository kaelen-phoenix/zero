# Tasks

## 1. Implementación

- [x] 1.1 En src/coord/progress.ts, agregar `remote: string` obligatorio a `PushDeps` y a `ResumeDeps`, para que el chequeo de tipos exija pasarlo, y documentarlo como el remoto configurado en la línea.
- [x] 1.2 En `pushProgress`, usar `remote` en `remote get-url`, `ls-remote` y `push`; en `resumeProgress`, usarlo en `ls-remote` y `fetch`. No cambiar la lógica del lease ni los resultados `pushed`, `lost` y `skipped`.
- [x] 1.3 Agregar el campo `remote` a los avisos del log sobre el remoto o la rama remota en ambas funciones, y quitar `origin` de sus textos y de los comentarios del archivo.
- [x] 1.4 En src/daemon.ts, pasar `remote: line.remote` en la llamada a `resumeProgress` y en el dep `pushProgress`.
- [x] 1.5 Actualizar las llamadas existentes en test/coord-progress.test.ts, test/coord-resume.test.ts, test/adopt-pr.test.ts y test/automerge-conflicts.test.ts para que pasen el remoto de la línea, sin cambiar lo que comprueban.
- [x] 1.6 En test/coord-progress.test.ts, permitir que las fábricas de prueba usen otro nombre de remoto y un `origin` ajeno opcional. Agregar los tests de subida: sin `origin` a través del daemon, `origin` intacto, los dos casos de `pr-refresh` y los avisos con el campo `remote`.
- [x] 1.7 En test/coord-resume.test.ts, permitir que las dos máquinas compartan un remoto de otro nombre sin `origin` (clon con `git clone -o upstream`). Agregar el test de retoma por el daemon en el mismo checkpoint y el de una rama homónima en un `origin` ajeno.
- [x] 1.8 Actualizar docs/agents/distributed.md: el avance se sube y se trae por el `remote` de la línea (por defecto `origin`), y una línea cuyo repositorio no tiene ese remoto solo deja un aviso y sigue.
- [x] 1.9 Correr `npm run typecheck`, `npm test` y `npx openspec validate --all`.
