# Proposal

## Why

Cuando pedís algo a demanda (una estación de un paquete, el destrabador, una auditoría de rendimiento, una actualización o una investigación), zero espera un rato a que el daemon lo tome y te cuenta qué pasó. Hoy esa espera está escrita cinco veces, casi igual. Con este cambio queda escrita una sola vez, en un módulo chico con sus propias pruebas, y las cinco la usan. Vos no vas a notar ninguna diferencia: los textos, los tiempos y los comandos siguen iguales. Lo que mejora es que cualquier ajuste futuro de la espera se hace en un solo lugar.

## What Changes

- Una sola espera para las corridas a demanda
- Supuesto: Alcance: solo se unifican los cinco bucles de src/app.ts. Los otros temporizadores de src/ quedan como están.
- Supuesto: Terminología: el pedido no fija el nombre de la función; `waitFor` es una sugerencia. `StationWait` conserva su nombre aunque también sirva para esperas que no son de estaciones.
- Supuesto: Caso borde: `undefined` significa «todavía no hay respuesta», así que una lectura no puede usarlo como resultado. Ninguna de las cinco lo necesita.
- Supuesto: Caso borde: un `pollMs` de 0 o negativo no se valida hoy y sigue igual, para no cambiar el comportamiento. Ningún llamador de src/ pasa `pollMs`.
- Supuesto: No funcional: lo esperado se sigue contando como suma de pasos y no con el reloj, así que una suspensión de la máquina no consume el límite. Hay que conservarlo.
- Supuesto: Integraciones: la CLI y el servidor MCP llaman a estas funciones con las mismas firmas y no se tocan. Algunas pruebas comparan el texto literal de src/cli.ts.
- Supuesto: La capacidad `agent-packages`, donde se especificaron varias de estas esperas, solo existe en cambios sin archivar; por eso se usa `factory-daemon`, que sí está en openspec/specs, con requisitos de nombre nuevo.

## Capabilities

### New Capabilities

### Modified Capabilities
- `factory-daemon`: Una sola espera para las corridas a demanda

## Impact

Generado por zero para el trabajo be75bd37.
