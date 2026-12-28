# Proposal

## Why

En una fábrica distribuida, cuando otra máquina termina un trabajo, la copia local se cierra con el estado de esa máquina y el motivo "Lo terminó la máquina X.". Hoy, si la otra máquina lo terminó como fallado, esta copia publica en el townhall un aviso de bloqueo sin la causa real, y además el resumen del scout y unjam la cuentan como una falla propia. Con este cambio, el townhall solo registra qué máquina lo terminó, y el resumen del scout y unjam ignoran esas copias, porque la máquina que lo terminó informa sus propias fallas. Se documenta en docs/agents/distributed.md con un cambio OpenSpec.

## What Changes

- Una copia local de un trabajo terminado en otra máquina no cuenta como falla ni traba
- Supuesto: endedElsewhere matches the reason by text (regex /^Lo terminó la máquina .+\.$/), so it relies on endedOn staying the only producer of that wording.
- Supuesto: Skipping the blocker also covers LOST_TO_ANOTHER and TAKEN_BY_ANOTHER copies, which end as stopped/failed locally; assumed intended since endedElsewhere already groups them.
- Supuesto: scoutDigest's 'Jobs in the last N days' total and retried/costly lists still include these copies; only 'Failed jobs' is filtered, as requested.
- Supuesto: unjam's other readers of failed jobs (discardResolved at unjam.ts ~582, refusedAtSpec) are left alone; a copy ended elsewhere has no spec refusal reason so it is unaffected.
- Supuesto: I could not run shell commands (read-only, Bash denied), so test file layout and the openspec change folder format were not inspected; the build station should copy a recent openspec/changes/zero-* folder as the template.

## Capabilities

### New Capabilities
- `distributed-factory`: Una copia local de un trabajo terminado en otra máquina no cuenta como falla ni traba

### Modified Capabilities

## Impact

Generado por zero para el trabajo d8ce94ab.
