# Spec Delta

## ADDED Requirements

### Requirement: Empty scenario steps are rejected
specProblems MUST report a problem for every scenario of a feasible spec whose `when` or `then` is empty or only whitespace, naming the requirement and the scenario.

#### Scenario: Blank when
- **WHEN** specProblems runs on a feasible spec whose only scenario has when " " and a non-empty then
- **THEN** it returns exactly one problem that mentions the requirement name and `when`

#### Scenario: Empty then
- **WHEN** specProblems runs on a feasible spec whose scenario has a non-empty when and then ""
- **THEN** it returns exactly one problem that mentions the requirement name and `then`

#### Scenario: Valid spec still passes
- **WHEN** specProblems runs on the test helper validSpec()
- **THEN** it returns an empty list

### Requirement: Blank tasks are rejected
specProblems MUST report a problem for every entry of a feasible spec's `tasks`, and of each stage's `tasks`, that is empty or only whitespace.

#### Scenario: Blank top-level task
- **WHEN** specProblems runs on a feasible spec with tasks ["Add the route", " "]
- **THEN** it returns exactly one problem that mentions a blank task

#### Scenario: Blank stage task
- **WHEN** specProblems runs on a feasible spec with two stages where the second has tasks [""]
- **THEN** it returns a problem that mentions stage 2 and a blank task

### Requirement: Feasible specs need a task
specProblems MUST report a problem when a feasible spec has no task at all, meaning its `tasks` is empty and it has no stage with tasks. An infeasible spec with a reason MUST still pass with no tasks.

#### Scenario: No tasks
- **WHEN** specProblems runs on a feasible spec with tasks [] and no stages
- **THEN** it returns exactly one problem saying a feasible spec needs at least one task

#### Scenario: Stages carry the tasks
- **WHEN** specProblems runs on a feasible spec with tasks [] and two stages that each have one non-blank task
- **THEN** it returns an empty list

#### Scenario: Infeasible without tasks
- **WHEN** specProblems runs on a spec with feasible false, a non-empty reason, no requirements and tasks []
- **THEN** it returns an empty list

### Requirement: Spec station self-review step
agents/spec.md MUST tell the spec station to run a self-review before it emits its output, written in English in the repository. The self-review MUST cover the categories scope, terminology consistent with the code, edge cases, non-functional requirements and integrations, and MUST record the most reasonable interpretation of each partial or missing category in `risks`. It MUST check that every requirement has a task and that every task serves a requirement (and a stage when there are `stages`), flag vague or untestable requirements, flag clashes with MUST conventions of AGENTS.md or openspec/specs/, and move what enlarges the change to `followUps`.

#### Scenario: Instructions carry the checklist
- **WHEN** a test reads agents/spec.md
- **THEN** it contains a line about the self-review that mentions scope, terminology, edge cases, non-functional requirements, integrations, `risks`, `followUps`, AGENTS.md and openspec/specs/

#### Scenario: Existing rules kept
- **WHEN** the existing tests of test/agents.test.ts, test/line-parts.test.ts, test/night-shift.test.ts and test/wording.test.ts run
- **THEN** they pass, so the title '# Station: spec — Kaelen zero', the `budget` rule, the stages rule and the web-data rule are unchanged
