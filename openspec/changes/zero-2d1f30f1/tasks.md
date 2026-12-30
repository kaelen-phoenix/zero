# Tasks

## 1. Migraciones duplicadas

- [x] 1.1 `src/line/migrations.ts`: detectar, renombrar a la siguiente versión libre o marca de tiempo posterior y resolver add/add.
- [x] 1.2 Conectarlo al flujo de actualización de `src/line/runner.ts` con su span, sin gastar un intento.
- [x] 1.3 Pruebas con git real en `test/migrations.test.ts` y `test/conflict-agents.test.ts`.
- [x] 1.4 Documentarlo en `docs/agents/production-line.md`.

## 2. Permisos permanentes por línea

- [x] 2.1 `protectedApprovals` en el esquema de la línea (`src/config.ts`, `src/init.ts`).
- [x] 2.2 Aplicarlo en verify, con span y registro en el informe del trabajo.
- [x] 2.3 Comando de terminal `zero line protegidas` y prueba de que el chat no lo expone.
- [x] 2.4 Documentarlo en `docs/agents/production-line.md`, `core.md` y los README.

## 3. Aviso y recordatorio de permisos

- [x] 3.1 `src/line/question-notices.ts`: aviso único y recordatorio a las 12 horas (o a la mitad si el plazo es corto), guardados en el kv.
- [x] 3.2 Pasada del daemon, comentario en el issue de origen y preguntas con vencimiento en `formatStatus`.
- [x] 3.3 Pruebas en `test/question-notices.test.ts` y documentación en `docs/agents/daemon.md` y `panel.md`.
