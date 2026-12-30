# Proposal

## Why

Cuando varias máquinas trabajan como una sola fábrica, cada una sube el avance de sus trabajos para que otra pueda seguirlos. Hoy ese avance va siempre al remoto llamado `origin`, aunque hayas configurado otro para la línea. Por eso puede no subirse nunca o terminar en un repositorio equivocado, como un fork. Con este cambio, el avance se sube y se retoma por el remoto que configuraste en la línea, y los avisos del registro dicen cuál es. La protección contra pisar cambios ajenos también mira ese remoto. Si tu línea usa `origin`, que es el valor por defecto, no cambia nada.

## What Changes

- Subir y retomar el avance por el remoto configurado en la línea
- Supuesto: Los requisitos sin archivar de zero-f3112c95 y zero-1912dd80 nombran `origin`. Se agregan requisitos con nombre propio; para una línea con otro remoto valen los nuevos, y con el valor por defecto coinciden.
- Supuesto: Se asume que todas las máquinas usan el mismo nombre de remoto para la línea. Si difieren y la base guardada es, por ejemplo, `upstream/main`, esa base no existe en la otra máquina y el trabajo empieza de cero, como hoy. Este cambio no lo resuelve.
- Supuesto: Un trabajo a medio hacer cuyo avance ya se había subido a un `origin` distinto del remoto de la línea puede terminar como perdido en su siguiente subida, o empezar de cero al retomarlo, porque la rama no está en el remoto correcto. Afecta solo a trabajos en curso al actualizar zero y no se agrega migración.
- Supuesto: Las ramas que ya se subieron por error a un `origin` ajeno no se borran.
- Supuesto: Si falta el remoto configurado no se prueba con `origin`: se omite la subida con un aviso, para no publicar en un repositorio equivocado.

## Capabilities

### New Capabilities
- `distributed-factory`: Subir y retomar el avance por el remoto configurado en la línea

### Modified Capabilities

## Impact

Generado por zero para el trabajo fc7dbc06.
