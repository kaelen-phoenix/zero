# Spec Delta

## Purpose

Cuando la fábrica trabaja en varias máquinas y hay que actualizar un pull request ya entregado, hoy la propia máquina sube la rama como progreso justo antes de integrar. Después se niega a actualizar el PR porque ve la rama remota en otro punto. Con este cambio la actualización acepta que la rama remota esté donde se dejó la entrega o en el punto que esta misma máquina subió como progreso. Si alguien más movió la rama a otro punto, sigue negándose con el mismo mensaje. Así los trabajos de actualización dejan de agotar intentos por este motivo.

## ADDED Requirements

### Requirement: Guard accepts own progress push
updatePullRequest MUST push when the remote branch is at the delivered head (existing.head) or at the sha this machine pushed as progress (existing.pushed, read from `coord:pushed:<jobId>`), and it MUST still push without forcing.

#### Scenario: remote at own progress sha
- **WHEN** integrate runs with existing {head: A, pushed: B} and the remote branch is at B, a fast-forward ancestor of the local tip
- **THEN** the result is ok, the delivery is existing.delivery and the remote branch is at the local tip

#### Scenario: remote at delivered head
- **WHEN** existing.pushed is absent and the remote branch is at existing.head
- **THEN** the push happens as before and the result is ok

### Requirement: Guard refuses any other sha
updatePullRequest MUST refuse with the existing message `La rama remota <branch> ya no está en <head8>, así que no se subió nada.` when the remote branch is at a sha that is neither existing.head nor existing.pushed, and it MUST NOT push.

#### Scenario: someone moved the branch
- **WHEN** the remote branch was moved by someone to a sha C different from head and pushed
- **THEN** the result is not ok with that message and the remote branch is still at C

### Requirement: Runner passes the known pushed sha
The runner MUST pass the value of `coord:pushed:<jobId>` as existing.pushed when it refreshes a pull request, so a PR update under coordination ends delivered with the base merge on the same branch.

#### Scenario: PR refresh with pushProgress
- **WHEN** a delivered job's pull request is refreshed with a coordination pushProgress dep, the job having a lease equal to the delivered head
- **THEN** the job ends delivered and origin's branch contains the base merge commit
