# Proposal

## Why

Cuando zero publica un texto (respuestas y avisos en issues, la sección de rendimiento y «Para aprender» de las solicitudes de cambio), tapa las rutas para no mostrar datos de tu máquina. Hoy, al encontrar una, borra también el resto de la línea. Con este cambio, si la ruta está entre comillas invertidas se reemplaza solo lo que hay entre ellas: «La ruta `/api/orders` devuelve 404 si no hay pedido» se publica como «La ruta `(ruta local)` devuelve 404 si no hay pedido». Las rutas sin comillas, o con comillas sin cerrar, se siguen cortando hasta el final de la línea. No hay excepciones nuevas: toda ruta que hoy se tapa se sigue tapando.

## What Changes

- Textos públicos: tapar solo la ruta entre comillas invertidas y conservar la oración
- Supuesto: Supuesto: con una cantidad impar de comillas invertidas no se sabe cuál está suelta, así que toda la línea mantiene el corte actual, aunque alguna ruta esté bien cerrada. Es la opción que menos muestra.
- Supuesto: Supuesto: dos o más comillas invertidas seguidas (``…`` o ```) no cuentan como par simple y mantienen el corte actual.
- Supuesto: Se reemplaza todo el contenido del par, como pide el pedido: un comando como `cat /opt/x` se publica solo como `(ruta local)`.
- Supuesto: El texto que sigue a una ruta entre comillas ahora se publica. Si incluye una ruta relativa (por ejemplo `src/a.ts`), se verá: el filtro nunca la consideró ruta local y hoy solo desaparecía por el corte.
- Supuesto: `publicText` limpia por separado los tramos entre direcciones web, y los pares se cuentan dentro de cada tramo. Una dirección entre comillas en la misma línea puede dejar una cantidad impar y mantener el corte actual: se pierde texto, pero no se muestra ninguna ruta.
- Supuesto: `file://` se borra hasta el próximo espacio y puede llevarse la comilla de cierre. En ese caso la línea queda impar y se corta como hoy, por lo que `file:///etc/hosts` entre comillas no conserva la oración.
- Supuesto: El pedido menciona las notas de investigación, pero sus issues usan una función local de src/intake/research.ts basada en `scrubLocal`, no la de src/public-text.ts, así que este cambio no las afecta.
- Supuesto: Un texto que ya trae `(ruta local)` entre comillas da `removed` false, porque no se quitó nada en esa pasada.
- Supuesto: No se pudieron correr los tests en esta estación. Los resultados esperados salen de leer el código y los confirma la estación de construcción.

## Capabilities

### New Capabilities

### Modified Capabilities
- `factory-secrets`: Textos públicos: tapar solo la ruta entre comillas invertidas y conservar la oración

## Impact

Generado por zero para el trabajo 7ff0cde9.
