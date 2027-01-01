# Tasks

## 1. Implementación

- [x] 1.1 Crear el cambio de OpenSpec en `openspec/changes/zero-f78f97fa/` (proposal, tasks y `specs/control-panel/spec.md`) con requisitos ADDED de nombre nuevo: `control-panel` todavía no tiene carpeta en `openspec/specs/`.
- [x] 1.2 En `src/state/store.ts`, agregar una función que calcule el límite superior exclusivo de un prefijo: incrementar el último punto de código (por puntos de código, no unidades UTF-16), saltar los sustitutos (U+D7FF pasa a U+E000), descartar los U+10FFFF finales y seguir con el anterior; sin límite si no queda ninguno.
- [x] 1.3 Reescribir `kvWithPrefix` con `key >= ?` y `key < ?` (sin el segundo cuando no hay límite superior) y `ORDER BY key`. El prefijo vacío devuelve todo.
- [x] 1.4 Agregar `CREATE INDEX IF NOT EXISTS jobs_created ON jobs(created_at)` a `SCHEMA`.
- [x] 1.5 Agregar al almacén la lectura de los más nuevos (por ejemplo `newestJobs({ line, status, limit })`) con `ORDER BY created_at DESC, rowid DESC LIMIT ?`, compartiendo con `listJobs` el armado del WHERE sin cambiar su comportamiento. Sin estados o con alguno final, impedir que el planificador elija `jobs_status` o `jobs_line` (por ejemplo con `+status` y `+line`) para que recorra `jobs_created`; con solo estados vivos, dejar que use `jobs_status`.
- [x] 1.6 En `src/app.ts`, permitir que `factoryView` reciba los trabajos locales también como función, evaluada solo después de comprobar que hay algo que unir; los demás llamadores no cambian. `requestsView` le pasa la lectura completa de esa forma y, si devuelve undefined, usa la lectura nueva con `REQUESTS_VIEW_MAX`.
- [x] 1.7 Extender `listGuestEvents(guests?, { before, limit })` con las condiciones y el LIMIT en SQL, omitiendo `before` cuando falta o es Infinity. Hacer que `guestsView` pida `GUEST_LOG_PAGE + 1` y calcule `older` con la fila sobrante; `guestLog` queda igual.
- [x] 1.8 Tests en `test/state.test.ts`: prefijos (`%`, `_`, `#`, no ASCII, vecinas, vacío), lectura de los más nuevos contra `listJobs`, índice en una base existente, `before` y `limit` de eventos, y planes de consulta sobre el SQL real capturado espiando `store.db.prepare`, no sobre una copia escrita en el test.
- [x] 1.9 Tests en `test/panel-requests.test.ts` y `test/coord-status.test.ts`: más de 200 pedidos con y sin filtros y fechas iguales, ausencia de lectura completa con una sola máquina, y unión sin cambios con varias.
- [x] 1.10 Tests en `test/panel-guests-owner.test.ts`: 200, 201 y 400 eventos, límite de 201 pedido al almacén, `antes` inválido o infinito, y `guestLog` completo.
- [x] 1.11 Actualizar `docs/agents/core.md` y `docs/agents/panel.md`; no tocar AGENTS.md. Correr `npm run typecheck`, `npm test`, `npm run build` y `npx openspec validate --all`.
