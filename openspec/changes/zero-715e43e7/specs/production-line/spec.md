# Spec Delta

## ADDED Requirements

### Requirement: Opt-in line setting
A line MUST be able to enable the ui station through `stations.ui` in the factory file; when absent, the line runs exactly as before, and unknown keys under `stations.ui` MUST be refused by the strict schema.

#### Scenario: absent
- **WHEN** a line has no stations.ui
- **THEN** the runner never starts a ui station span and review's prompt has no ui block

#### Scenario: configured
- **WHEN** the factory file sets stations.ui with a list of file globs
- **THEN** the config loads and the globs are available on the line; an unknown key under stations.ui fails validation

### Requirement: File-pattern trigger
The ui station SHALL run only when the attempt's diff against the base touches at least one file matching the ui globs (default: .tsx, .jsx, .vue, .svelte, .css, .scss, .html and the panel's files under src/panel/); otherwise it MUST be skipped without running an agent and without consuming an attempt.

#### Scenario: no ui files
- **WHEN** the diff only changes src/foo.ts
- **THEN** no agent runs for ui, the attempt counter is unchanged and a skipped span (zero.skipped=true) is recorded

#### Scenario: ui file touched
- **WHEN** the diff changes src/panel/html.ts or a .tsx file
- **THEN** the ui agent runs once after verify passes and before review

### Requirement: Read-only validated report
The ui agent SHALL run read-only and MUST return a report validated by a schema with console errors, missing expected elements, new accessibility violations, screenshot paths and a `source` field marking the content as rendered by the page; anything it writes in the work copy MUST be discarded and an invalid report MUST NOT reach review.

#### Scenario: valid report
- **WHEN** the fake agent returns a report that matches the schema
- **THEN** it is accepted and its screenshot paths are under ZERO_HOME

#### Scenario: invalid report
- **WHEN** the fake agent returns output that violates the schema
- **THEN** the station retries as other agent stations do and no ui block is given to review

#### Scenario: writes discarded
- **WHEN** the fake ui agent modifies a file in the work copy
- **THEN** the change is discarded and a warning is logged

### Requirement: Report goes to review as data
Review MUST receive the ui report in its prompt as a block labelled untrusted data from the rendered page, and no other station except review SHALL receive it.

#### Scenario: review prompt
- **WHEN** the ui station produced a report
- **THEN** review's prompt contains the block with its untrusted-data label, while security's and build's prompts do not

#### Scenario: skipped
- **WHEN** the ui station was skipped
- **THEN** review's prompt contains no ui block

### Requirement: No blocking on failure to test
If the ui station cannot complete (no browser available, agent failure after its retries), the line MUST go on to review with a note that the ui check did not run, and MUST NOT fail the job for that reason alone.

#### Scenario: unavailable
- **WHEN** the ui agent fails twice
- **THEN** review still runs and its prompt says the ui check could not be completed

### Requirement: Docs and spec
The change SHALL be documented in docs/agents/production-line.md and described in an OpenSpec change under openspec/changes/ that passes `npx openspec validate --all`.

#### Scenario: validation
- **WHEN** npx openspec validate --all runs
- **THEN** it passes and test/docs.test.ts passes
