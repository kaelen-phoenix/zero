# Tasks

## 1. Implementación

- [ ] 1.1 Crear la change de OpenSpec openspec/changes/zero-c6f751af/ (proposal.md, tasks.md, specs/production-line/spec.md con un delta ADDED Requirements) que describa la cota por cortes del mismo trabajo, el tope de 4 horas y que otros trabajos no cuentan; verificar con `npx openspec validate --all`.
- [ ] 1.2 En src/line/pace.ts: agregar una función exportada (p. ej. `lastTimeoutMs(history, jobId, command, now): number | undefined`) que lea `history.spansSince(VERIFY_COMMAND_SPAN, now - 30 días)`, filtre por `s.jobId === jobId`, `s.attrs["process.command_line"] === command`, `s.attrs["zero.timed_out"] === true` y `zero.timeout_ms` numérico finito positivo, y devuelva el `zero.timeout_ms` del último (orden de start).
- [ ] 1.3 En src/line/pace.ts: agregar a `verifyTimeoutMs` un parámetro opcional `jobId?: string` al final; cuando está, calcular `retry = Math.min(2 * (lastTimeoutMs(...) ?? 0), MAX_LEARNED_MS)` y devolver `Math.max(floor, learned, retry)`. Actualizar el comentario de la función.
- [ ] 1.4 En src/line/runner.ts:1145 pasar `jobId` a `verifyTimeoutMs(store, line, command, nowOf(deps), jobId)`. No cambiar src/line/drill.ts (sigue sin jobId).
- [ ] 1.5 En test/pace.test.ts, dentro de 'the time limit of a verify command', agregar tests con el historial falso: sin cortes previos, un corte en el mismo trabajo (40 min), dos cortes (80 min), corte de otro comando, corte en otro trabajo (no cuenta), sin jobId (no cuenta), tope de 4 horas y límite de la línea mayor. Los tests existentes no se modifican.
- [ ] 1.6 Si es factible con los helpers existentes (como el test cercano a test/pace.test.ts:258 que ya produce un corte con zero.timeout_ms 3000), agregar un test de runJob que verifique que el segundo intento registra zero.timeout_ms al doble del primero.
- [ ] 1.7 Agregar una frase en inglés en docs/agents/production-line.md, en la descripción de `verifyTimeoutMs` (línea 9): if the same command already timed out in the same job, the next limit is at least twice the last limit that cut it (capped at 4 hours), and only that job's history counts. No tocar AGENTS.md.
- [ ] 1.8 Correr `npm run typecheck`, `npm test` y `npx openspec validate --all`.
