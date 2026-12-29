# Spec Delta

## Purpose

Cuando varias máquinas trabajan como una sola fábrica, zero a veces descarta la actualización de un pull request ya resuelta y revisada, y dice «Lo retomó otra máquina de la fábrica» aunque no sea cierto. Pasa cuando GitHub actualizó la rama por su cuenta o cuando el pull request lo adoptó la fábrica. Con este cambio, zero mira dónde está la rama remota antes de subir y acepta dos puntos conocidos: lo último que subió esta máquina o el commit desde el que empezó la actualización. Si hay un commit de otra persona, no lo pisa. Los trabajos comunes siguen igual.

## ADDED Requirements

### Requirement: Progress push of a refresh accepts the refresh head
When a job has a `pr-refresh` mark and its branch exists on `origin`, `pushProgress` SHALL read the commit the remote branch is at and, if it is the sha in `coord:pushed:<job>` or the mark's `head`, push with `--force-with-lease` set to exactly that commit.

#### Scenario: Update after GitHub's updateBranch
- **WHEN** `coord:pushed:<job>` holds the delivered head, GitHub's `updateBranch` moved the remote branch and `pollMerges` followed it, the base then conflicts, `pollMerges` takes the job back and `runJob` runs with the real `pushProgress` and a claim held by this machine
- **THEN** the job ends delivered with its same pull request, the remote tip contains both the commit GitHub made and the new base, `coord:pushed:<job>` equals the remote tip, and no blocker saying `No se actualizó el pull request` is posted

#### Scenario: Adopted pull request without a previous record
- **WHEN** a pull request is adopted with `adoptPullRequest`, `coord:pushed:<job>` does not exist, and `runJob` runs with the real `pushProgress` and a claim held by this machine
- **THEN** the job ends delivered, the remote branch contains the adopted head and the base, no other pull request is opened, and `coord:pushed:<job>` equals the remote tip

#### Scenario: Second push of the same refresh
- **WHEN** `pushProgress` already pushed once during a refresh, the branch gets another commit and `pushProgress` runs again with the mark's `head` unchanged
- **THEN** it returns `pushed` and the remote branch is at the new local tip

### Requirement: Someone else's commit is respected
When a job has a `pr-refresh` mark and its remote branch is at a commit that is neither the sha in `coord:pushed:<job>` nor the mark's `head`, `pushProgress` MUST return `lost` without moving the remote branch, the local branch, `coord:pushed:<job>` or `progress/<job>`.

#### Scenario: Foreign commit on the remote branch
- **WHEN** another clone pushes a commit to the branch after the refresh mark was written and `pushProgress` runs
- **THEN** it returns `lost`, the remote branch stays at the foreign commit, and the local branch, `coord:pushed:<job>` and `progress/<job>` are as they were

### Requirement: An unreadable remote skips the push
When a job has a `pr-refresh` mark and the remote branch cannot be read, `pushProgress` MUST return `skipped`, log a warning and push nothing.

#### Scenario: Remote does not answer
- **WHEN** the job has a `pr-refresh` mark, `origin` points to a repository path that does not exist and `pushProgress` runs
- **THEN** it returns `skipped`, and `coord:pushed:<job>` and `progress/<job>` are unchanged

### Requirement: The refresh head counts as published
When a job has a `pr-refresh` mark, `pushProgress` MUST pass the mark's `head` to `scrubBranch` as already published, together with the last pushed sha and the base, so commits reachable from that head keep their SHAs.

#### Scenario: Published commit with AI attribution
- **WHEN** the mark's `head` is a commit already on the remote whose message has an AI attribution line, the line's repository has no remote-tracking ref for the branch, the local branch has one more commit on top that also has an attribution line, and `pushProgress` runs
- **THEN** it returns `pushed`, the mark's `head` is still an ancestor of the remote tip with the same SHA, and the message of the new commit has no attribution line

### Requirement: Jobs without a refresh mark are unchanged
When a job has no `pr-refresh` mark, `pushProgress` SHALL keep taking its lease only from `coord:pushed:<job>`, with no record meaning that the branch must not exist on the remote.

#### Scenario: First push of a common job
- **WHEN** a job without a mark or a record runs `pushProgress` and its branch does not exist on `origin`
- **THEN** it returns `pushed` and `coord:pushed:<job>` equals the remote tip

#### Scenario: Existing remote branch without a record
- **WHEN** a job without a mark or a record runs `pushProgress` and its branch already exists on `origin` at another commit
- **THEN** it returns `lost` and the remote branch does not move
