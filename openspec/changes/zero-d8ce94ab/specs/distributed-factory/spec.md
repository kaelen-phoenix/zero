# Spec Delta

## Purpose

En una fábrica distribuida, cuando otra máquina termina un trabajo, la copia local se cierra con el estado de esa máquina y el motivo "Lo terminó la máquina X.". Hoy, si la otra máquina lo terminó como fallado, esta copia publica en el townhall un aviso de bloqueo sin la causa real, y además el resumen del scout y unjam la cuentan como una falla propia. Con este cambio, el townhall solo registra qué máquina lo terminó, y el resumen del scout y unjam ignoran esas copias, porque la máquina que lo terminó informa sus propias fallas. Se documenta en docs/agents/distributed.md con un cambio OpenSpec.

## ADDED Requirements

### Requirement: No blocker for a copy ended elsewhere
finalizeJob MUST publish only the `run` post, and no `blocker` post, when the job it finalizes as failed has a reason for which `endedElsewhere` is true (`endedOn(name)`, LOST_TO_ANOTHER or TAKEN_BY_ANOTHER).

#### Scenario: copy ended failed on another machine
- **WHEN** finalizeJob closes a local job as failed with reason endedOn('DESKTOP-X')
- **THEN** the townhall receives one `run` post whose body says 'Lo terminó la máquina DESKTOP-X.' and no post of kind `blocker`

#### Scenario: local failure still posts a blocker
- **WHEN** finalizeJob closes a local job as failed with an ordinary reason such as 'npm test terminó con código 1'
- **THEN** the townhall receives the `run` post and a `blocker` post with that reason

### Requirement: Scout digest skips copies ended elsewhere
scoutDigest MUST NOT list in its 'Failed jobs' block a failed job for which `endedElsewhere` is true, while still listing other failed jobs.

#### Scenario: mixed failed jobs
- **WHEN** the store has a failed job with reason 'Lo terminó la máquina M.' and a failed job with reason 'boom', both within the digest window
- **THEN** the 'Failed jobs' block contains only the job with 'boom'

### Requirement: Unjam does not take copies ended elsewhere as jams
collectJams MUST NOT produce a `failed-job` jam for a failed job for which `endedElsewhere` is true, and MUST still produce one for a locally failed job.

#### Scenario: copy ended failed elsewhere
- **WHEN** collectJams runs on a line with a recently failed job whose reason is endedOn('M')
- **THEN** no jam with id `job:<id>` is returned

#### Scenario: local failure
- **WHEN** collectJams runs on a line with a recently failed job with reason 'boom'
- **THEN** a `failed-job` jam for it is returned
