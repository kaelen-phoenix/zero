# Tasks

## 1. Implementación

- [ ] 1.1 Crear el cambio de OpenSpec de este trabajo en `openspec/changes/`, con requisitos agregados (ADDED) a `factory-daemon`, y validarlo con `npx openspec validate --all`.
- [ ] 1.2 Crear `src/wait.ts` con la interfaz `StationWait` (mismos campos y comentario) y una función genérica, por ejemplo `waitFor<T>(read: () => T | undefined, wait: StationWait): Promise<T | undefined>`, con el temporizador real por defecto, `pollMs` de 1000 ms, la cuenta de lo esperado y el recorte del último paso. No debe importar nada de `src/app.ts`.
- [ ] 1.3 En `src/app.ts`, importar la función y el tipo desde `./wait.js`, reexportar `StationWait` y quitar su definición local.
- [ ] 1.4 Reescribir `waitStationStart`, `waitUnjamStart`, `waitPerformanceAudit` y `waitUpdate` sobre la función: cada lectura devuelve el resultado final o `undefined`, y el texto de pendiente se usa cuando vence. Mantener el orden de las condiciones y los textos exactos.
- [ ] 1.5 Reescribir `waitResearchRun` sobre la misma función, sin tocar `waitResearchStart` ni `waitResearchEnd`.
- [ ] 1.6 Crear `test/wait.test.ts` con un `sleep` falso que registra los pasos: respuesta inmediata, respuesta tras varias consultas, último paso recortado, intervalo por defecto, límite 0 y vencimiento. Sumar la comprobación de que `src/app.ts` no repite el bucle e importar ahí `type StationWait` desde `../src/app.js`.
- [ ] 1.7 Nombrar `src/wait.ts` en `docs/agents/core.md`: qué hace y que toda espera de una corrida a demanda pasa por ahí.
- [ ] 1.8 Correr `npm run typecheck`, `npm test` y `npm run build`, sin modificar las pruebas existentes de las esperas.
