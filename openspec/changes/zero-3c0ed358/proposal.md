# Proposal

## Why

Cuando falle un comando de verificación (por ejemplo `npm test`), el texto del problema se va a leer limpio, sin secuencias como `[90m` o `[32m✓[39m`. Vas a verlo así en los bloqueos y avisos nuevos, en la CLI, el panel y el chat, y el agente que corrige va a recibir el mismo texto. Como los códigos dejan de ocupar lugar, en los 8.000 caracteres que se guardan entra más información útil. Los mensajes ya guardados no se modifican.

## What Changes

- Salida de verify sin códigos de color
- Supuesto: Alcance: solo se limpia la salida de los comandos de verificación que corre `verifyChange`. La salida de `setup`, la del simulacro y los registros de CI siguen como están.
- Supuesto: Los bloqueos, avisos de la plaza y retroalimentaciones ya guardados (como los de e40bc485) no se reescriben.
- Supuesto: Solo se quitan secuencias CSI y OSC, como pide el pedido. Otras secuencias de escape de dos bytes, los `\r` de barras de progreso y las secuencias incompletas quedan como están.
- Supuesto: Restos como `[90m` que ya lleguen sin el carácter ESC no se quitan, para no borrar texto legítimo entre corchetes.
- Supuesto: El pedido dice que no hay limpieza de ANSI en src/: en realidad `failedTests` (src/line/automerge.ts) ya quita colores, pero solo para los registros de CI. No hace falta cambiarlo.

## Capabilities

### New Capabilities

### Modified Capabilities
- `production-line`: Salida de verify sin códigos de color

## Impact

Generado por zero para el trabajo 3c0ed358.
