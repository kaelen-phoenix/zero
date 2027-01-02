# Tasks

## 1. Implementación

- [ ] 1.1 En test/initiative-scan.test.ts, cambiar la raíz "docs/agents" por "docs" y agregar un control aparte sobre docs/, README.md, README.es.md y AGENTS.md para `usdPerNight`, `nightShift` y `\b(el|del|al|un) iniciativa\b`, con aserciones del patrón sobre cadenas de ejemplo. Correrlo y verlo fallar.
- [ ] 1.2 En docs/adr/0002-paquetes-de-agentes.md (línea 18), cambiar `limits.usdPerNight` por `limits.usdPerInitiative`.
- [ ] 1.3 En docs/adr/0005-costos-de-ci.md, línea 34: «la llenan la iniciativa, unjam y la promoción» y «para que la iniciativa la proponga»; línea 99: «limitar la iniciativa (`limits.usdPerInitiative`)». No tocar las menciones «de noche» sobre horarios de CI (líneas 75 a 81).
- [ ] 1.4 En docs/revision-linea-produccion.md: línea 66, remitir a «Iniciativa» en README.es.md; línea 82, «la iniciativa»; líneas 87 y 98, `limits.usdPerInitiative`.
- [ ] 1.5 En la sección «Propuestas que requieren cambios de código» de la misma revisión, ajustar la introducción y marcar cada punto con su estado y el archivo que lo muestra: 1 pendiente (src/line/runner.ts: `callCap` va como `maxBudgetUsd` al motor, pero el prompt de spec y build no lo incluye); 2 aplicada en parte (src/line/runner.ts y agents/build.md); 3 pendiente (src/line/runner.ts: el prompt de review y security no lleva `memory`); 4 pendiente (src/line/runner.ts: el prompt de review y security no lleva `job.feedback`). Volver a confirmar cada uno en el código antes de escribirlo.
- [ ] 1.6 En test/agents.test.ts, agregar los tests de estados y rutas citadas de las cuatro propuestas y de la referencia a la sección «Iniciativa».
- [ ] 1.7 Correr test/initiative-scan.test.ts, test/initiative-compat.test.ts, test/agents.test.ts, test/wording.test.ts y test/docs.test.ts, y después `npm run typecheck`.
