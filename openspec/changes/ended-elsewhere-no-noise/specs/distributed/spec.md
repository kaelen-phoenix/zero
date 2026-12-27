# Spec Delta

## ADDED Requirements

### Requirement: No blocker for a copy ended elsewhere
finalizeJob MUST publish only the `run` post, and no `blocker` post, when the job it finalizes as failed has a reason for which `endedElsewhere` is true.

#### Scenario: copy ended failed on another machine
- **WHEN** finalizeJob closes a local job as failed with reason endedOn('DESKTOP-X')
- **THEN** the townhall receives one `run` post and no post of kind `blocker`

### Requirement: Scout digest skips copies ended elsewhere
scoutDigest MUST NOT list in its 'Failed jobs' block a failed job for which `endedElsewhere` is true.

#### Scenario: mixed failed jobs
- **WHEN** the store has a copy ended elsewhere and a locally failed job
- **THEN** the 'Failed jobs' block contains only the local one

### Requirement: Unjam does not take copies ended elsewhere as jams
collectJams MUST NOT produce a `failed-job` jam for a failed job for which `endedElsewhere` is true.

#### Scenario: copy ended failed elsewhere
- **WHEN** collectJams runs with such a job
- **THEN** no jam `job:<id>` is returned
