# Spec Delta

## ADDED Requirements

### Requirement: kv-json-reader
The system SHALL provide readKvJson<T>(store, key) in src/state/kv.ts that returns the parsed value, or undefined when the key is missing, empty or its JSON cannot be parsed, and never throws.

#### Scenario: missing
- **WHEN** the key does not exist
- **THEN** readKvJson returns undefined

#### Scenario: valid
- **WHEN** the key holds valid JSON
- **THEN** readKvJson returns the parsed value

#### Scenario: corrupt
- **WHEN** the key holds text that is not JSON
- **THEN** readKvJson returns undefined without throwing

### Requirement: single-reader
The local readJson copies in package-auto-update, line/unjam, line/performance and line/research MUST be replaced by readKvJson, with the same results as before.

#### Scenario: unchanged
- **WHEN** the existing tests for unjam, performance, research and package auto update run
- **THEN** they pass unchanged and no local readJson remains in those four files

### Requirement: read-merge-state
src/line/automerge.ts SHALL export readMergeState(store, jobId): MergeState | undefined built on readKvJson, and automerge, train, discard, panel/server, intake/comments (and self-update/app reads of mergeKey that parse it) MUST use it instead of JSON.parse of the mergeKey value.

#### Scenario: missing key
- **WHEN** a job has no merge state
- **THEN** readMergeState returns undefined and callers behave as before (treated as empty state)

#### Scenario: corrupt state
- **WHEN** the merge state of a job holds invalid JSON
- **THEN** readMergeState returns undefined and the caller does not throw

### Requirement: poll-isolation
pollMerges MUST keep processing the other watched pull requests when the merge state of one job is corrupt.

#### Scenario: one corrupt
- **WHEN** two delivered auto-merge jobs exist and the first one's automerge:<id> kv value is not valid JSON
- **THEN** pollMerges does not throw and the second pull request is still merged or processed
