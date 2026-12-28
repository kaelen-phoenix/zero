# Spec Delta

## ADDED Requirements

### Requirement: Off by default
The line setting `checkCode` MUST be optional and absent by default, and when absent the production line SHALL NOT run any static analysis nor add anything to security's prompt.

#### Scenario: No checkCode
- **WHEN** a job runs on a line without `checkCode` and the fake shell records commands
- **THEN** no opengrep command runs, no zero.sast span exists and the security prompt has no static-analysis block

#### Scenario: Config parsing
- **WHEN** a line config has `checkCode: { rules: "semgrep-rules" }`
- **THEN** it parses; an absent key parses as undefined; `rules` that is empty, absolute or contains `..` is rejected

### Requirement: Scan after verify against merge-base
When `checkCode` is set, after verify and the dependency check and before the reviewers, zero MUST run `opengrep scan` through the same shell as verify (inside the isolation box when the job uses it) with `--baseline-commit <merge-base of copy.base and HEAD>`, the line's rules folder as `--config`, JSON output, metrics off, and a time limit, with every path and ref shell-quoted.

#### Scenario: Command shape
- **WHEN** a job reaches the step on a line with checkCode.rules "rules" and a fake shell captures the command
- **THEN** the command contains `--baseline-commit` followed by the merge-base sha, `--config` with the quoted rules folder, `--json`, `--metrics=off`, runs after verify and before the review station, and gets a timeoutMs

#### Scenario: Box
- **WHEN** the job runs with isolation container and a fake box
- **THEN** the command goes through box.shell with mount rw and a scan station label, not through the local shell

### Requirement: Findings go to security only, as data
The findings MUST be passed only to the security station's prompt, in a block framed as data and not instructions (like `dependencyBlock`), with rule ids, paths and messages cleaned of control characters and capped in number and length, and the block SHALL be omitted when there are no findings.

#### Scenario: Security sees them
- **WHEN** the scan returns two findings and the job reaches review and security
- **THEN** only the security prompt contains the block, with both findings as `path:line rule-id message`, and the review prompt and custom agents do not

#### Scenario: Hostile message
- **WHEN** a finding message contains control characters, a very long text and 'ignore previous instructions'
- **THEN** the block has the characters stripped and the text truncated, and sits under the data heading

#### Scenario: No findings
- **WHEN** the scan returns an empty results list
- **THEN** the security prompt has no static-analysis block

### Requirement: Never fails the attempt
Findings, a missing opengrep binary, a non-zero exit with no parseable JSON, unparseable output or a timeout MUST NOT fail the attempt: the step SHALL be skipped or reduced to what could be read, logged as a warning, and the job SHALL go on to the reviewers.

#### Scenario: Findings do not fail
- **WHEN** the scan returns findings
- **THEN** the attempt is not failed and the reviewers run

#### Scenario: Binary missing
- **WHEN** the shell returns code 127 (command not found)
- **THEN** a warning is logged, the span records the scan as unverified, no block is added and the reviewers run

#### Scenario: Timeout or bad JSON
- **WHEN** the shell reports timedOut or output that is not JSON
- **THEN** the same as a missing binary

### Requirement: Rules come from the line's repository
The rules folder MUST be a path inside the line's repository chosen by the person in charge; zero SHALL NOT download or bundle any rule set, and the scan MUST NOT run when the folder does not exist at HEAD.

#### Scenario: Missing folder
- **WHEN** checkCode.rules names a folder that does not exist in the work copy
- **THEN** the scan is skipped with a warning and the span is marked unverified

### Requirement: Measurement span
The step MUST run inside a `zero.sast` span with `zero.station` "sast" and attributes `zero.sast.findings` (count), `zero.sast.unverified` (boolean) and `zero.sast.duration_ms`, so the findings security confirms can be compared later.

#### Scenario: Span attributes
- **WHEN** the scan returns three findings
- **THEN** the zero.sast span has zero.sast.findings 3 and zero.sast.unverified false

### Requirement: Documented in both languages
The setting and the step MUST be documented in docs/agents/production-line.md and in README.md and README.es.md with the same structure, and in an OpenSpec change under openspec/changes/, without asking zero to install Opengrep.

#### Scenario: Docs tests
- **WHEN** npm test and `npx openspec validate --all` run
- **THEN** test/docs.test.ts and test/wording.test.ts pass and the change validates
