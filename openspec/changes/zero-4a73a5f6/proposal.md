# Proposal

## Why

Los dos README van a explicar la revisión de interfaz, una opción que ya existe y que hoy no figura: cómo prenderla, cuándo corre, qué archivos mira, qué recibe la revisión general y qué pasa si no hay navegador. También van a decir su límite: zero no instala un navegador, y el motor tiene que poder abrirlo con permisos de solo lectura. El ejemplo de rutas protegidas va a mostrar también `.zero/**`, que zero ya protege por defecto. Se documentan además `remote` y `package`, dos opciones de línea que faltaban. Desde ahora, un test falla y nombra la opción si alguien agrega una a la línea sin documentarla en los dos idiomas. El funcionamiento de la fábrica no cambia.

## What Changes

- Documentar la revisión de interfaz (`stations.ui`) y exigir que toda opción de línea esté en los README
- Supuesto: Alcance real de la opción: con el motor Claude, los permisos de lectura solo aprueban leer archivos y git diff, log, show y ls (src/engines/claude.ts:10), así que no se ve cómo el agente podría levantar el servidor ni abrir un navegador. No se probó con un motor real. Por eso la sección dice el requisito y no promete que funcione con cualquier motor.
- Supuesto: Capturas: zero pide guardarlas en `jobs/<trabajo>/ui` de ZERO_HOME y descarta un informe que nombre otra ruta, pero no comprueba que los archivos existan. Además, la caja solo monta la copia de trabajo (src/box/run.ts:99). El README tiene que describir lo que zero pide y controla, sin asegurar que las capturas queden guardadas.
- Supuesto: "Nunca hace fallar el intento por sí sola" se refiere al paso: `review` puede devolver el cambio a build después de leer el informe.
- Supuesto: El cambio sin archivar openspec/changes/zero-d10dcfd2 fija la línea vieja de `protectedPaths` sin `.zero/**`. Este requisito la reemplaza; al archivar los dos hay que conservar el de este trabajo. No se edita el cambio anterior.
- Supuesto: La comprobación mira si el nombre aparece, no si la explicación es buena. Los nombres que también son estaciones u opciones globales (`build`, `scout`, `agents`, `remote`) pueden contar por esa otra mención; por eso `remote` y `package` tienen un requisito propio.
- Supuesto: Se interpretó que alcanza con las claves de primer nivel de la línea y las de `stations`, como dice el pedido; las subclaves (por ejemplo `checkMutation.report`) quedan afuera.
- Supuesto: test/docs.test.ts exige los mismos encabezados y bloques en los dos idiomas, y test/wording.test.ts controla cómo se nombra a quien lee: los dos README se cambian juntos.

## Capabilities

### New Capabilities

### Modified Capabilities
- `production-line`: Documentar la revisión de interfaz (`stations.ui`) y exigir que toda opción de línea esté en los README

## Impact

Generado por zero para el trabajo 4a73a5f6.
