# Proposal

## Why

Hoy, si `npm test` tarda más de 20 minutos en esta máquina, cada intento del trabajo se corta a los 20 minutos y el trabajo falla, aunque los tests pasen, porque el límite solo aprende de corridas aprobadas. Con este cambio, cuando un comando de verify ya se cortó por tiempo en el mismo trabajo, el siguiente intento recibe al menos el doble del límite que lo cortó (20 → 40 → 80 minutos), con un tope de 4 horas. Solo cuenta el historial de ese trabajo, así un comando colgado en un trabajo no alarga los límites de los demás.

## What Changes

- Verify: el reintento de un comando cortado por tiempo recibe el doble de límite
- Supuesto: Se usa `spansSince` con la ventana de 30 días para no ampliar la interfaz `VerifyHistory`; un trabajo estacionado más de 30 días perdería el historial de sus cortes (caso raro, el límite vuelve al piso).
- Supuesto: Se toma el `zero.timeout_ms` del corte más reciente (no el mayor); como cada corte posterior ya usa el límite duplicado, el resultado es el mismo en la progresión normal.
- Supuesto: Solo cuentan spans con `zero.timed_out === true` y `zero.timeout_ms` numérico; los spans viejos sin `zero.timeout_ms` no suben el límite.
- Supuesto: Un comando realmente colgado quema más tiempo por intento (hasta 20+40+80 minutos en tres intentos); es el costo aceptado por la propuesta.
- Supuesto: El test de integración con runJob puede ser costoso de armar; si no hay forma limpia con los helpers, alcanza con los tests unitarios de pace y el cambio de una línea en runner.ts.

## Capabilities

### New Capabilities

### Modified Capabilities
- `production-line`: Verify: el reintento de un comando cortado por tiempo recibe el doble de límite

## Impact

Generado por zero para el trabajo c6f751af.
