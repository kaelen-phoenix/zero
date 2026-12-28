# Proposal

## Why

A veces la fábrica sube su avance a un pull request y después la actualización falla. Hoy la copia local de esa rama queda atrasada y el pull request se traba para siempre, sin explicación. Con este cambio, en la revisión siguiente la fábrica reconoce que ese avance lo subió esta misma máquina, pone al día la rama local y vuelve a intentar resolver el conflicto o arreglar los checks, con los mismos límites de intentos de siempre. Solo lo hace cuando es seguro: si lo último que hay en el pull request lo subió otra persona, si la rama local tiene commits propios que se perderían o si la rama está abierta en otra copia de trabajo, no toca nada. En esos casos, el motivo que ves dice que la rama local no coincide con la del pull request.

La rama local del trabajo 38b788e2 quedó en ade8900 porque `finalizeJob` (src/line/finish.ts) la devuelve a la punta del mark `prRefreshKey` cuando la actualización falla, aunque `pushProgress` ya haya subido el avance (f8c50e6) a la rama remota.

## What Changes

- Retomar un pull request cuya rama local quedó atrás de lo que subió la propia fábrica
- Supuesto: Supuesto: la punta remota es el `headSha` que informa GitHub en esa misma revisión. No se agrega un `ls-remote`, porque la subida posterior ya vuelve a comparar la rama remota en `updatePullRequest`.
- Supuesto: Supuesto: `pushProgress` sube siempre a `origin`, y el commit que falta se trae de `line.remote`, como pide la propuesta. Si una línea usa otro remoto y el commit no está ahí, el fetch no lo encuentra y no se toca nada.
- Supuesto: Supuesto: una rama local que no existe cuenta como que no coincide. No se crea, y el motivo mostrado es el nuevo.
- Supuesto: Una actualización que vuelve a fallar después de subir puede repetir el ciclo con una punta nueva. Lo acotan los límites que ya existen (`MAX_RESOLUTIONS` y `MAX_CHECK_FIXES`), que no cambian.
- Supuesto: La rama local se adelanta antes de traer la rama base. Si ese fetch falla, queda adelantada y el trabajo no vuelve a la cola; es inofensivo, porque coincide con el pull request y la revisión siguiente sigue desde ahí.
- Supuesto: El motivo nuevo también aparece en el comentario del pull request cuando es la primera vez que se avisa. La clave `reported` no cambia, así que un pull request ya avisado no recibe otro comentario.
- Supuesto: Si la punta subida ya contiene la base actual y no hay conflicto, no hay nada que retomar: el pull request sigue el camino normal de checks y fusión.
- Supuesto: Los pull requests adoptados en un tren cuya punta se movió por un avance de la fábrica se siguen frenando antes, con el motivo de que alguien subió algo después de la verificación. Ese caso no cambia acá.

## Capabilities

### New Capabilities

### Modified Capabilities
- `production-line`: Retomar un pull request cuya rama local quedó atrás de lo que subió la propia fábrica

## Impact

Generado por zero para el trabajo 390a2276.
