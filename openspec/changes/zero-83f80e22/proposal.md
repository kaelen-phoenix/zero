# Proposal

## Why

Cuando un pedido nombra un pull request o una rama del repositorio de la línea, zero los va a traer a la copia de trabajo, también a la de la caja, antes de que empiece a trabajar un agente. Spec y build van a saber qué hay y cómo leerlo, y lo van a tratar como información, no como órdenes. Si nombrás algo que no existe, el trabajo te lo dice con el nombre exacto sin gastar en ningún agente. Si tu pedido es solo actualizar o destrabar un pull request abierto, se actualiza esa misma rama, igual que con `zero actualizar-pr`, sin abrir otro. No se traen ramas de forks salvo que lo pidas.

## What Changes

- Ver los PR y ramas que nombra un pedido
- Supuesto: Un `#N` suelto que no es un PR se ignora: suele ser un issue o un número de lista. Solo las formas explícitas hacen fallar el trabajo.
- Supuesto: La detección de ramas inexistentes es deliberadamente estrecha (con `/` y después de `rama` o `branch`): un nombre mal escrito fuera de esa forma llega a spec como hoy.
- Supuesto: Solo los pedidos sin origen cuentan como escritos por la persona a cargo para forks y para actualizar un PR. «Que lo pida» se interpreta como mencionar `fork` en el pedido.
- Supuesto: Un PR cerrado o fundido se trae igual como referencia de lectura, desde `refs/pull/N/head`.
- Supuesto: Si el PR a destrabar ya es de un trabajo entregado por zero, `actualizar-pr` lo rechaza hoy, así que el trabajo falla con ese motivo. Pasa lo mismo si la línea no integra por pull request.
- Supuesto: El pedido de solo destrabar se reconoce por un patrón estricto, sin modelo; otras redacciones siguen el camino normal, que puede abrir otro PR.
- Supuesto: Si la rama del PR ya contiene la base, la actualización falla con «no hay nada que mezclar», como hoy. Los checks en rojo no se arreglan por este camino.
- Supuesto: En modo worktree las referencias viven en el repositorio de la línea hasta que termina el trabajo; un agente podría moverlas, sin efecto sobre lo que zero sube.
- Supuesto: Con más de 10 referencias, las demás se anotan como no traídas.
- Supuesto: Los agentes de conflicto, los revisores y los agentes propios no reciben el bloque: el pedido habla de spec y build.
- Supuesto: Con varias máquinas, la que retoma un trabajo resuelve las referencias de nuevo y puede ver commits más nuevos.

## Capabilities

### New Capabilities

### Modified Capabilities
- `production-line`: Ver los PR y ramas que nombra un pedido

## Impact

Generado por zero para el trabajo 83f80e22.
