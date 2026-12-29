# Proposal

## Why

Cuando varias máquinas trabajan como una sola fábrica, zero a veces descarta la actualización de un pull request ya resuelta y revisada, y dice «Lo retomó otra máquina de la fábrica» aunque no sea cierto. Pasa cuando GitHub actualizó la rama por su cuenta o cuando el pull request lo adoptó la fábrica. Con este cambio, zero mira dónde está la rama remota antes de subir y acepta dos puntos conocidos: lo último que subió esta máquina o el commit desde el que empezó la actualización. Si hay un commit de otra persona, no lo pisa. Los trabajos comunes siguen igual.

## What Changes

- Subir la actualización de un pull request que GitHub movió o que fue adoptado
- Supuesto: El problema se confirmó leyendo el código, sin reproducirlo en una corrida. Las pruebas de `updateBranch` y de adopción deben fallar con el código actual antes del arreglo.
- Supuesto: Supuesto: si la rama no existe en `origin`, se conserva el comportamiento de hoy. Sin registro se sube con un lease vacío, que exige que la rama no exista; con registro, git la rechaza y termina en `lost`. La propuesta no cubre este caso.
- Supuesto: Supuesto: si no se puede leer la rama remota, el resultado es `skipped`, como cualquier otro corte de red en `pushProgress`; el trabajo sigue y `integrate` vuelve a mirar el remoto.
- Supuesto: `pushProgress` sigue usando el remoto `origin`, aunque la línea configure otro en `remote`. En esas líneas la consulta mira `origin`, el mismo lugar al que se sube.
- Supuesto: Un commit ajeno en la rama sigue terminando con el motivo «Lo retomó otra máquina de la fábrica», que en ese caso tampoco es exacto. La propuesta pide conservar `lost`, así que el texto queda fuera de este cambio.
- Supuesto: Cada subida de avance de una actualización suma una consulta `ls-remote`. Los trabajos comunes no la hacen.
- Supuesto: `src/coord/progress.ts` pasa a importar `src/line/finish.ts`. Por los imports revisados no se ve un ciclo; typecheck, build y las pruebas deben confirmarlo.

## Capabilities

### New Capabilities
- `pull-request-update`: Subir la actualización de un pull request que GitHub movió o que fue adoptado

### Modified Capabilities

## Impact

Generado por zero para el trabajo 1912dd80.
