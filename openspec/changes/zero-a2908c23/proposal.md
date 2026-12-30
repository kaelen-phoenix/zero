# Proposal

## Why

Cuando corran los tests del proyecto, ya no vas a ver los mensajes que imprimen los tests que pasan; solo los de los que fallan. La salida queda mucho más corta, así es más probable que los nombres de los tests fallidos queden dentro del tramo final del log que guarda la verificación. No cambia qué tests corren ni su resultado, y no se agregan dependencias.

## What Changes

- Mostrar solo los logs de los tests que fallan
- Repetir al final de stdout los nombres de lo que falló (hasta 30), porque Vitest informa los fallos por stderr y verify puede leerlos antes del final de stdout
- Supuesto: La salida final que guarda verify son los últimos 8.000 caracteres (`MAX_FEEDBACK` en src/line/verify.ts). Con muchos fallos, o con errores muy largos, algún nombre puede quedar recortado igual. Este cambio reduce el ruido, pero no garantiza que aparezcan todos.
- Supuesto: Los logs impresos fuera de un test (al cargar un módulo, por ejemplo) también pueden dejar de verse. Para depurar, se puede correr `npx vitest run --silent=false`.
- Supuesto: Lo que se escriba directo en process.stdout o process.stderr, sin pasar por console, se sigue viendo.
- Supuesto: La configuración también la usa Stryker (stryker.config.json). Callar la consola no cambia los resultados de los tests.
- Supuesto: El test nuevo lanza un Vitest hijo dentro de la suite. Supuesto: con un solo archivo de prueba temporal tarda pocos segundos y no necesita más que el timeout actual.
- Supuesto: Se supone que se puede agregar un archivo de test nuevo: el pedido dice que no se cambie ningún test existente.

## Capabilities

### New Capabilities
- `test-suite-stability`: Mostrar solo los logs de los tests que fallan

### Modified Capabilities

## Impact

Generado por zero para el trabajo a2908c23.
