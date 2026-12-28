# Spec Delta

## ADDED Requirements

### Requirement: A local branch behind the factory's own push is brought to the pull request's head
When the local branch of a delivered job is not at the pull request's head, `takeBack` and `fixChecks` SHALL fast-forward it to that head and go on as if it had been there, only if the head equals the sha this machine recorded in `coord:pushed:<job>`, the local tip is an ancestor of the head, and the branch is not checked out in any work copy.

#### Scenario: An update that failed after pushing its progress is taken back on the next look
- **WHEN** a job updating its pull request pushes its progress through `pushProgress` and then fails, so `finalizeJob` leaves the local branch at the earlier head and the remote branch ahead, the base moves again in conflict, and `pollMerges` runs with the pull request's `headSha` at the pushed sha and `mergeable: false`
- **THEN** the job is `queued`, the local branch is at the pushed sha, `MergeState.resolving` and the `head` of the prRefreshKey mark are that sha, and running the job ends `delivered` with a remote tip that contains both the pushed sha and the new base commit

#### Scenario: Failed checks are fixed from the pushed head
- **WHEN** the local branch is behind the head recorded in `coord:pushed:<job>`, the pull request is mergeable and up to date with its base, its check failed again after its rerun at that head, and `pollMerges` runs
- **THEN** the job is `queued` at station `build` with the checks' feedback, `MergeState.fixing` is the pushed sha and the local branch is at it

### Requirement: A missing commit is fetched from the line's remote
When the head equals the recorded pushed sha but its commit is not in the line's repository, zero SHALL fetch the branch from the line's configured `remote` without writing the local branch, and MUST check the ancestor condition on the fetched commit before moving the branch.

#### Scenario: The commit is only on the remote
- **WHEN** the remote branch has a commit on top of the local tip that the line's repository does not have, `coord:pushed:<job>` holds that sha, the pull request is in conflict with its base and `pollMerges` runs
- **THEN** the commit exists in the line's repository, the local branch is at it and the job is `queued`

### Requirement: Nothing is touched when a condition is not met
When any of the conditions is not met, or the commit cannot be fetched, zero MUST NOT move the local branch, push, put the job back in the queue, write the prRefreshKey mark or count a resolution or a fix.

#### Scenario: Someone else's commit on the remote branch
- **WHEN** another person pushed a commit on the job's remote branch, `coord:pushed:<job>` holds the earlier head, the pull request is in conflict and `pollMerges` runs
- **THEN** the job stays `delivered`, the local and remote branches stay where they were, there is no prRefreshKey mark and `MergeState.resolutions` is absent

#### Scenario: The local branch has commits of its own
- **WHEN** the local branch has a commit that is not in the pull request's head, `coord:pushed:<job>` holds that head, the pull request is in conflict and `pollMerges` runs
- **THEN** the local branch keeps its tip and the job stays `delivered` with no prRefreshKey mark

#### Scenario: The branch is open in another work copy
- **WHEN** the local branch is behind the recorded pushed head and is checked out in another worktree, the pull request is in conflict and `pollMerges` runs
- **THEN** the local branch keeps its tip and the job stays `delivered` with no prRefreshKey mark

#### Scenario: Someone else's commit with failed checks
- **WHEN** another person pushed a commit on the job's remote branch, `coord:pushed:<job>` holds the earlier head, the checks of the new head failed again after its rerun with nothing left to try on GitHub, and `pollMerges` runs
- **THEN** the job stays `delivered`, the local branch stays where it was and `MergeState.fixes` is absent

### Requirement: The reason says that the local branch does not match
When a pull request is left blocked because its local branch is not at the head and could not be brought to it, the `why` of its `MergeState` SHALL keep the problem's text first and add `la rama local no coincide con la del pull request`.

#### Scenario: In conflict with its base
- **WHEN** `takeBack` refuses a pull request in conflict because the local branch does not match its head
- **THEN** `MergeState.status` is `blocked` and `why` is `en conflicto con la rama base; la rama local no coincide con la del pull request`

#### Scenario: With failed checks
- **WHEN** `fixChecks` refuses a pull request whose check `test` failed because the local branch does not match its head
- **THEN** `MergeState.status` is `blocked` and `why` is `fallaron los checks test; la rama local no coincide con la del pull request`

#### Scenario: Told once
- **WHEN** `pollMerges` looks again, after the backoff ends, at the same head in the same situation
- **THEN** the pull request still has a single comment from the factory about that problem
