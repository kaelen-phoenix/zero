# Spec Delta

## Purpose

Two fixes that unblock the person in charge. (1) The distributed factory can talk to its coordination repository again. Before, every check failed with "Invalid tree info" because zero asked GitHub to create an empty tree, which GitHub refuses. Now each record goes on a tree with one small fixed file, created once and reused. The way machines take and hand over jobs does not change, and records already written can still be read and updated. (2) `zero line pause <línea>` and `zero line resume <línea>` work again instead of printing the help and exiting with code 2. `archive`, `restore` and `remove` keep working, and a test runs the real command for each of the five subcommands.

## ADDED Requirements

### Requirement: Coordination commits use a non-empty tree
githubCoord SHALL write every coordination commit (create, update and write) on a tree that holds one fixed file, created through the git data API with a non-empty `tree` array, and it MUST NOT call createTree with an empty `tree` array.

#### Scenario: A fake API that rejects empty trees like GitHub
- **WHEN** githubCoord runs claimJob, heartbeat, releaseJob and probeCoord against a fake GitHub where POST git/trees with `tree: []` answers 422 'Invalid tree info' and POST git/commits with an unknown tree sha answers 422
- **THEN** every operation succeeds, no POST git/trees request has an empty `tree` array, and every commit created points at a tree sha the fake returned

#### Scenario: Tree created once per adapter
- **WHEN** one githubCoord instance creates, updates and writes several records
- **THEN** the fake sees exactly one successful POST git/trees request

#### Scenario: A failed tree creation is retried
- **WHEN** the first POST git/trees fails with a 5xx and a later operation runs
- **THEN** the later operation creates the tree again and succeeds

### Requirement: Compare-and-swap and records unchanged
githubCoord MUST keep the coordination protocol: records stay in the commit message under refs/heads/zero-coord/<name>, creating an existing ref or a non-fast-forward update SHALL still raise CoordConflict, and a record whose commit sits on any other tree SHALL still be readable and updatable by compare-and-swap.

#### Scenario: Conflict still detected
- **WHEN** a record is updated from a stale sha through the fake that rejects empty trees
- **THEN** update rejects with CoordConflict and read returns the last good data

#### Scenario: Existing record on another tree
- **WHEN** the fake already holds refs/heads/zero-coord/claims/job1 pointing at a commit on a different tree, with a valid claim message
- **THEN** read returns that message, and update from its sha succeeds as a fast-forward with the new data

#### Scenario: No Actions calls
- **WHEN** the full protocol scenario runs
- **THEN** no request path contains /actions/

### Requirement: zero line pause and resume work from the CLI
`zero line pause <línea>` and `zero line resume <línea>` SHALL pause and resume the line through pauseLine/resumeLine, print the result text and exit with code 0.

#### Scenario: Pause
- **WHEN** the CLI runs `line pause demo` with ZERO_HOME set to a test factory that has a line demo
- **THEN** the exit code is 0, stdout contains 'en pausa' and kv line-paused:demo is set

#### Scenario: Resume
- **WHEN** the CLI then runs `line resume demo`
- **THEN** the exit code is 0, stdout contains 'reanudada' and kv line-paused:demo is gone

### Requirement: zero line archive, restore and remove keep working
`zero line archive <línea>`, `zero line restore <línea>` and `zero line remove <línea> -y` MUST keep working from a single `line` branch of the CLI, each exiting with code 0, and `zero line` with an unknown subcommand or no line name SHALL still print the help and exit with code 2.

#### Scenario: Archive and restore
- **WHEN** the CLI runs `line archive demo` and then `line restore demo` on a test factory
- **THEN** both exit with 0, the factory file has demo under archivedLines after the first and back under lines after the second

#### Scenario: Remove
- **WHEN** the CLI runs `line remove demo -y`
- **THEN** the exit code is 0 and demo is in neither lines nor archivedLines of the factory file

#### Scenario: Bad usage
- **WHEN** the CLI runs `line pause` with no line name, or `line foo demo`
- **THEN** the exit code is 2
