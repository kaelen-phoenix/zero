# Spec Delta

## ADDED Requirements

### Requirement: Reintento con el doble de límite tras un corte en el mismo trabajo
`verifyTimeoutMs` SHALL aceptar el id del trabajo y, cuando en ese trabajo el mismo comando (`process.command_line`) ya tiene un span `zero.verify.command` terminado con `zero.timed_out: true` y un `zero.timeout_ms` numérico, MUST devolver al menos el doble del `zero.timeout_ms` del más reciente de esos cortes, además de las cotas actuales (límite de la línea y el doble de la corrida aprobada más lenta).

#### Scenario: sin cortes previos
- **WHEN** el historial no tiene spans cortados por tiempo del trabajo y no hay corridas aprobadas, y se llama verifyTimeoutMs con jobId 'j1' para 'npm test'
- **THEN** devuelve 20 minutos (o el verifyTimeoutMinutes de la línea), igual que hoy

#### Scenario: un corte en el mismo trabajo
- **WHEN** el historial tiene un span zero.verify.command del trabajo 'j1' para 'npm test' con status 'error', zero.timed_out true y zero.timeout_ms 1200000, y se llama con jobId 'j1'
- **THEN** devuelve 40 minutos (2400000 ms)

#### Scenario: dos cortes seguidos
- **WHEN** el trabajo 'j1' tiene dos cortes de 'npm test', el primero con zero.timeout_ms de 20 minutos y el más reciente con 40 minutos
- **THEN** devuelve 80 minutos

#### Scenario: corte de otro comando no cuenta
- **WHEN** el trabajo 'j1' tiene un corte de 'npm run lint' con zero.timeout_ms 1200000 y se pide el límite de 'npm test'
- **THEN** devuelve 20 minutos

### Requirement: Solo cuenta el historial del propio trabajo
Los cortes por tiempo de otros trabajos, y las llamadas sin id de trabajo (como el simulacro de regeneración), MUST NOT aumentar el límite de verify.

#### Scenario: corte en otro trabajo
- **WHEN** el historial tiene un corte de 'npm test' con zero.timeout_ms 1200000 en el trabajo 'j2' (de la misma línea) y se llama con jobId 'j1'
- **THEN** devuelve 20 minutos

#### Scenario: sin id de trabajo
- **WHEN** el historial tiene un corte de 'npm test' en 'j1' y se llama verifyTimeoutMs sin jobId
- **THEN** devuelve 20 minutos

### Requirement: Tope de 4 horas para la cota por cortes
La cota que viene de cortes previos MUST NOT superar 4 horas; el límite final SHALL seguir siendo el mayor entre el de la línea y las cotas topadas.

#### Scenario: tope
- **WHEN** el trabajo 'j1' tiene un corte de 'npm test' con zero.timeout_ms de 3 horas
- **THEN** devuelve 4 horas (14400000 ms)

#### Scenario: el límite de la línea gana
- **WHEN** la línea tiene verifyTimeoutMinutes 300 y el trabajo tiene un corte con zero.timeout_ms de 3 horas
- **THEN** devuelve 300 minutos

### Requirement: La estación verify pasa el id del trabajo
La estación verify del runner SHALL calcular el límite de cada comando con `verifyTimeoutMs` pasando el id del trabajo en curso, de modo que el segundo intento de un comando que se cortó por tiempo en el primero corra con el doble del límite.

#### Scenario: segundo intento con el doble
- **WHEN** en un trabajo real de test (runJob con agentes falsos) el primer intento de verify se corta por tiempo con un límite L registrado en zero.timeout_ms
- **THEN** el span zero.verify.command del segundo intento registra zero.timeout_ms igual a 2·L
