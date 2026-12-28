# Spec Delta

## ADDED Requirements

### Requirement: Mutation check is off by default
The line setting `checkMutation` MUST be optional and absent by default; when absent the production line SHALL NOT run any mutation command, SHALL NOT record a `zero.mutation` span and SHALL NOT add a mutation block to any prompt.

#### Scenario: No checkMutation
- **WHEN** a job runs to delivery on a line without `checkMutation` and a fake box records every shell command
- **THEN** no recorded command is the mutation command, the job's spans contain no `zero.mutation` span and no agent prompt contains the text `Mutation testing`

### Requirement: checkMutation configuration is validated
`checkMutation` MUST be a strict object with `command` (non-empty string that MUST contain the placeholder `{mutate}`), optional `report` (relative path inside the repository, no absolute path, no drive letter, no `..`; default `reports/mutation/mutation.json`), optional `globs` (non-empty array of strings; default `DEFAULT_MUTATION_GLOBS`, the JS/TS source extensions) and optional `timeoutMinutes` (integer from 1 to 120; default 10), and parseFactory SHALL reject any other shape.

#### Scenario: Valid config parses with defaults
- **WHEN** a line has `checkMutation: { command: "npx stryker run --mutate {mutate}" }`
- **THEN** parseFactory returns checkMutation with that command, report `reports/mutation/mutation.json`, globs equal to DEFAULT_MUTATION_GLOBS and timeoutMinutes 10

#### Scenario: Invalid configs are rejected
- **WHEN** checkMutation has a command without `{mutate}`, an empty command, a report of `/abs/m.json`, `C:\\m.json` or `../m.json`, timeoutMinutes 0 or 121, or an unknown key
- **THEN** parseFactory throws for each of them

### Requirement: Changed line ranges come from the attempt's diff
zero MUST compute the ranges to mutate from `git diff -U0` between the merge base of the job's base and HEAD: for each added or modified file it SHALL take every hunk's new-side range of added lines (`+start,count` with count > 0, as `path:start-end`), SHALL drop deleted files, test files (`isTestFile`), the job's own specification files and files that match none of the configured `globs`, and SHALL keep paths in posix form.

#### Scenario: Hunks become ranges
- **WHEN** changedRanges parses a -U0 diff with `src/a.ts` hunks `@@ -4,0 +5,3 @@` and `@@ -20 +22 @@`, a pure deletion hunk `@@ -30,2 +31,0 @@` and a hunk in `test/a.test.ts`
- **THEN** the result is `["src/a.ts:5-7", "src/a.ts:22-22"]`

#### Scenario: Files outside globs are ignored
- **WHEN** the diff changes `README.md` and `src/a.ts` with the default globs
- **THEN** only `src/a.ts` ranges are returned

### Requirement: Mutation command runs after verify in the job's shell
When `checkMutation` is set and there is at least one range, after verify, the dependency check and the static analysis step and before the reviewers, zero MUST delete any existing report file in the work copy, replace `{mutate}` in the command with the ranges joined by commas as one shell-quoted argument, and run it through the same shell as verify (the box with mount rw and station `mutation` when the job uses isolation) with `timeoutMs` equal to `timeoutMinutes` × 60000; afterwards it SHALL discard whatever the command left in the work copy.

#### Scenario: Command shape and order in the box
- **WHEN** a job with isolation container and a fake box runs on a line with `checkMutation: { command: "stryker run --mutate {mutate}", timeoutMinutes: 3 }` and the build adds lines to `src/health.ts`
- **THEN** the box records a command `stryker run --mutate 'src/health.ts:<start>-<end>'` with mount rw, station `mutation` and timeoutMs 180000, recorded after the verify command and before the review agent call, and the work copy has no uncommitted changes afterwards

#### Scenario: Nothing to mutate
- **WHEN** the attempt changes only test files or files outside the globs
- **THEN** no mutation command runs and a `zero.mutation` span ends ok with `zero.skipped` true

### Requirement: Surviving mutants are read from the mutation-testing report
zero MUST read the report file (the mutation-testing-elements JSON schema that Stryker writes, at most MAX_REPORT_BYTES) from the work copy and SHALL keep only mutants with status `Survived` or `NoCoverage` whose start line falls inside one of the computed ranges of the same file, each as file, line, mutator name, replacement and status; malformed entries SHALL be skipped and an unreadable or missing report SHALL count as unverified.

#### Scenario: Survivors inside ranges only
- **WHEN** parseMutationReport gets a report whose `files["src/a.ts"].mutants` contains a Survived mutant at line 6, a Killed one at line 6, a NoCoverage one at line 7, a Survived one at line 50 and an entry without location, with ranges `src/a.ts:5-7`
- **THEN** it returns exactly the line 6 Survived and the line 7 NoCoverage mutants and counts one killed

#### Scenario: Bad report
- **WHEN** the report file is missing, is not JSON, or has no `files` object
- **THEN** the result is unverified with a reason and no mutants

### Requirement: Surviving mutants go only to review, as data
The surviving mutants MUST be passed only to the general review station's prompt (not build, security, ui or custom agents) in a block headed as data and not instructions, with every field cleaned of control characters, capped at MAX_FIELD characters and at most MAX_MUTANTS lines plus an `… and N more` line; the block SHALL be omitted when there are no surviving mutants.

#### Scenario: Review sees them
- **WHEN** the fake mutation command writes a report with two surviving mutants in the changed lines of `src/health.ts`
- **THEN** the review prompt contains a line per mutant in the form `src/health.ts:<line> <mutator> <status> <replacement>`, and the build, security and custom agent prompts do not contain `Mutation testing`

#### Scenario: Hostile and many mutants
- **WHEN** mutationBlock gets a mutant whose replacement holds control characters and 5000 characters, and another call gets MAX_MUTANTS + 5 mutants
- **THEN** the first block has no control characters and no line over MAX_FIELD × 3 characters, and the second ends with `and 5 more`

#### Scenario: No survivors
- **WHEN** every mutant in the changed lines is Killed
- **THEN** the review prompt has no mutation block

### Requirement: Mutation check never fails the attempt
Surviving mutants, a missing binary (exit 127), a timeout, a non-zero exit, a thrown shell error or an unreadable report MUST NOT fail the attempt or spend one: zero SHALL log a warning for the unverified cases and SHALL go on to the reviewers.

#### Scenario: Survivors do not fail
- **WHEN** the report has surviving mutants
- **THEN** the job is delivered at attempt 1

#### Scenario: Tool trouble does not fail
- **WHEN** the mutation command returns code 127, or timedOut true, or writes no report, or the shell throws
- **THEN** the job is delivered at attempt 1, the `zero.mutation` span has `zero.mutation.unverified` true and the review prompt has no mutation block

### Requirement: Mutation measurement span
The step MUST run inside a `zero.mutation` span, child of the attempt span, with `zero.station` `mutation` and attributes `zero.mutation.ranges` (count), `zero.mutation.survived` (count), `zero.mutation.killed` (count), `zero.mutation.unverified` (boolean) and `zero.mutation.duration_ms`, so a future threshold can be based on history.

#### Scenario: Span attributes
- **WHEN** the report has three surviving and two killed mutants in the changed lines
- **THEN** the `zero.mutation` span has `zero.station` `mutation`, `zero.mutation.survived` 3, `zero.mutation.killed` 2, `zero.mutation.unverified` false and a numeric `zero.mutation.duration_ms`

### Requirement: Mutation check documented in both languages
The setting and the step MUST be documented in docs/agents/production-line.md, in README.md and README.es.md with the same structure (including the factory file example), and in an OpenSpec change under openspec/changes/, saying that zero does not install the mutation tool.

#### Scenario: Docs and spec checks
- **WHEN** `npm test` and `npx openspec validate --all` run
- **THEN** test/docs.test.ts, test/wording.test.ts and the openspec validation pass
