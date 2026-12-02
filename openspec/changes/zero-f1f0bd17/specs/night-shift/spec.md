# Spec Delta

## Purpose

When a pull request is blocked by failed checks, the unjam diagnosis currently sees only the end of the failed log, so it has to guess whether the failure is intermittent or the change broke something. With this change, zero itself checks how each of those checks ends at the tip of the base branch (passes, fails or still running) and adds one line per check to what unjam reads. GitHub is asked at most once per repository and base branch on each pass. If GitHub does not answer, the jam stays as it is today and a warning is written to the log.

## ADDED Requirements

### Requirement: Base outcome of each failed check
For each failed check of a pull-request jam, `withCheckLogs` SHALL add the check's outcome at the tip of the pull request's base branch (`PullRequestState.base`, or else `line.baseBranch`), read through `MergeApi.checks(<base branch>)`, as `passes`, `fails` or `running`. The outcome is `fails` when a completed, non-cancelled, non-billing run of that name failed. Otherwise it is `running` when a run of that name has not finished, and `passes` when every completed run of that name passed. When the base has no run of that name, no outcome is added.

#### Scenario: Check passes on the base
- **WHEN** a blocked pull request's head has check 'android' failed and the fake MergeApi's checks(<base>) returns 'android' done and ok
- **THEN** the unjam prompt contains, for that check, the line 'on the base branch <base>: passes'

#### Scenario: Check fails on the base
- **WHEN** checks(<base>) returns 'android' done and not ok
- **THEN** the unjam prompt contains 'on the base branch <base>: fails' for 'android'

#### Scenario: Check still running on the base
- **WHEN** checks(<base>) returns 'android' not done and no failed run of that name
- **THEN** the unjam prompt contains 'on the base branch <base>: running' for 'android'

#### Scenario: Check absent on the base
- **WHEN** checks(<base>) returns no run named 'android'
- **THEN** the prompt has the failed-check block for 'android' and no 'on the base branch' line for it

### Requirement: Base read once per pass
Within one unjam pass (`unjamPass` or `urgentUnjamPass`), the checks of a base branch MUST be read at most once per repository and base branch, whatever the number of jams and failed checks that need it.

#### Scenario: Several pull requests share one base read
- **WHEN** three blocked pull requests of the same repository and base branch each fail check 'android' and the pass runs
- **THEN** the fake MergeApi's checks was called with the base branch exactly once and the prompt shows the base outcome for all three

### Requirement: Failed base read leaves the jam as before
When reading the base branch's checks throws, `withCheckLogs` SHALL log a warning and keep each failed check of the jam with its log as it would have been without the base read, and MUST NOT drop the jam or its checks.

#### Scenario: Base query fails
- **WHEN** the fake MergeApi's checks throws for the base branch but returns the head's failed 'android' check and failedLog returns a log
- **THEN** the prompt still contains 'failed check android, end of its log' and the log, contains no 'on the base branch' line, and the pass completes with the diagnosis stored
