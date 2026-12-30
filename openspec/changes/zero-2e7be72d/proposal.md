# Proposal

## Why

Vas a poder prender, línea por línea, una opción que viene apagada. Con ella, si un cambio agrega una migración de base de datos y también código que la usa, zero lo entrega en dos pull requests, en orden: 1. Primero la migración, junto con los archivos que indiques que viajan con ella (tipos generados y sus pruebas). zero comprueba que esa parte sola pase la verificación. 2. Después el resto, recién cuando la primera esté fundida y el workflow que indiques (por ejemplo «Migraciones») haya terminado bien. Si falla o tarda demasiado, zero se detiene y te avisa. Si la migración borra o cambia algo que ya existe, o zero no puede asegurar que es inofensiva, no la separa: te pregunta. Si un pull request ya abierto falla porque le falta una columna o tabla que él mismo agrega, zero no gasta un arreglo automático: te lo explica y propone separarlo. Nada depende de un proveedor de base de datos en particular. Con la opción apagada, todo sigue como hoy.

## What Changes

- Entregar la migración antes que el código que la usa
- Supuesto: zero no puede saber si el código depende de la migración: toma cualquier cambio de código junto a una migración nueva como dependiente. A lo sumo separa de más.
- Supuesto: Los tipos generados y las pruebas de la migración viajan en el primer PR solo si sus rutas están en `alongside`; zero no los genera ni los adivina.
- Supuesto: La lista de SQL permitido es conservadora: preguntará por cosas inofensivas (por ejemplo CREATE OR REPLACE FUNCTION) y por migraciones que no son SQL.
- Supuesto: Sin `applied`, la segunda parte sigue apenas se funde la primera, aunque la migración tarde en aplicarse.
- Supuesto: El diagnóstico depende de que el log nombre la tabla o columna; una prueba e2e que solo falla por tiempo de espera no se reconoce y gasta un arreglo como hoy.
- Supuesto: El diagnóstico actúa solo con la opción prendida y solo propone: separar un PR ya abierto queda a cargo de la persona.
- Supuesto: Detener o descartar un trabajo retenido no cierra el primer pull request ni revierte una migración ya fundida.
- Supuesto: En modo caja, la rama de la primera parte debe armarse, verificarse y publicarse desde la copia aislada, nunca corriendo verify en la máquina.
- Supuesto: Si traer la base a la rama del trabajo requiere resolver conflictos, valen las reglas de siempre: intento dentro de `maxAttempts` y aprobación nueva cuando la política la pide.
- Supuesto: En una fábrica distribuida el registro y la espera son locales: la segunda parte sale de la misma máquina, y la build debe comprobar que liberar el claim con el trabajo en cola no deje que otra lo repita.

## Capabilities

### New Capabilities
- `migration-delivery`: Entregar la migración antes que el código que la usa

### Modified Capabilities

## Impact

Generado por zero para el trabajo 2e7be72d.
