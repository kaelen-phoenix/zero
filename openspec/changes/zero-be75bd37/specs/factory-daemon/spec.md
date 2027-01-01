# Spec Delta

## ADDED Requirements

### Requirement: Espera única con límite
El módulo `src/wait.ts` SHALL exportar una función genérica que consulta una lectura hasta que devuelve un valor distinto de `undefined`, y entonces devuelve ese valor, o hasta que lo esperado alcanza `timeoutMs`, y entonces devuelve `undefined`. Consulta siempre antes de dormir y vuelve a consultar después del último paso.

#### Scenario: Respuesta inmediata
- **WHEN** la primera consulta devuelve un valor
- **THEN** la función devuelve ese valor con una sola consulta y sin llamar a `sleep`

#### Scenario: Respuesta después de varias consultas
- **WHEN** la lectura devuelve `undefined` dos veces y un valor en la tercera, con `timeoutMs: 1000` y `pollMs: 100`
- **THEN** la función devuelve el valor tras tres consultas, y `sleep` recibió exactamente 100 y 100

#### Scenario: Límite cero
- **WHEN** `timeoutMs` es 0 y la lectura devuelve `undefined`
- **THEN** la función devuelve `undefined` con una sola consulta y sin llamar a `sleep`

#### Scenario: Vencimiento sin respuesta
- **WHEN** la lectura nunca devuelve un valor, con `timeoutMs: 300` y `pollMs: 100`
- **THEN** la función devuelve `undefined` tras cuatro consultas, y `sleep` recibió 100, 100 y 100

### Requirement: Pasos de la espera
Cada paso de la espera SHALL durar `pollMs`, 1000 ms si no se indica, recortado al tiempo que queda hasta `timeoutMs`, de modo que la suma de los pasos nunca pase del límite.

#### Scenario: Último paso recortado
- **WHEN** la lectura nunca devuelve un valor, con `timeoutMs: 250` y `pollMs: 100`
- **THEN** `sleep` recibió exactamente 100, 100 y 50

#### Scenario: Intervalo por defecto
- **WHEN** la lectura nunca devuelve un valor, con `timeoutMs: 2500` y sin `pollMs`
- **THEN** `sleep` recibió exactamente 1000, 1000 y 500

### Requirement: Las esperas a demanda conservan su comportamiento
`waitStationStart`, `waitUnjamStart`, `waitPerformanceAudit`, `waitUpdate`, `waitResearchStart` y `waitResearchEnd` MUST usar la función de `src/wait.ts` y conservar sus firmas, textos, resultados y tiempos, y `src/app.ts` MUST seguir exportando el tipo `StationWait`.

#### Scenario: Pruebas actuales sin cambios
- **WHEN** se corren test/package-on-demand.test.ts, test/unjam-on-demand.test.ts, test/performance-audit.test.ts, test/self-update-request.test.ts y test/research-on-demand.test.ts sin modificarlos
- **THEN** todas pasan

#### Scenario: Un solo bucle
- **WHEN** una prueba lee el código de src/app.ts
- **THEN** no contiene el cálculo del paso `wait.timeoutMs - waited`, e importa la función desde `./wait.js`

#### Scenario: Tipo reexportado
- **WHEN** una prueba importa `type StationWait` desde `../src/app.js` y se corre `npm run typecheck`
- **THEN** la verificación de tipos termina sin errores
