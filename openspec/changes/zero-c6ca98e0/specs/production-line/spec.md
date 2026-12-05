# Spec Delta

## ADDED Requirements

### Requirement: Reject a requirement with a blank name
For a feasible spec, specProblems MUST report the problem `requirement N has an empty name` (N being the 1-based position of the requirement) for every requirement whose name is empty or only whitespace.

#### Scenario: Blank requirement name
- **WHEN** specProblems is called with validSpec() whose only requirement has name " " and otherwise valid text and scenarios
- **THEN** the result is exactly ["requirement 1 has an empty name"]

#### Scenario: Valid spec stays valid
- **WHEN** specProblems is called with validSpec()
- **THEN** the result is an empty list

#### Scenario: Infeasible spec is exempt
- **WHEN** specProblems is called with feasible false, a non-empty reason and a requirement with an empty name
- **THEN** the result is an empty list

### Requirement: Reject a scenario with a blank name
For a feasible spec, specProblems MUST report the problem `requirement "<requirement name>" scenario N has an empty name` (N being the 1-based position of the scenario within its requirement) for every scenario whose name is empty or only whitespace.

#### Scenario: Blank scenario name
- **WHEN** specProblems is called with validSpec() whose requirement "Health check" has two scenarios, the second named "" with non-empty when and then
- **THEN** the result is exactly ["requirement \"Health check\" scenario 2 has an empty name"]

### Requirement: Progress records with blank names are refused
readProgress MUST return undefined for a progress record at checkpoint spec or review whose spec has a requirement or a scenario with a blank name.

#### Scenario: Record with blank requirement name
- **WHEN** readProgress reads an otherwise sound record (as built by record() in test/coord-resume.test.ts) whose spec is validSpec() with a requirement named ""
- **THEN** it returns undefined, while the same record with validSpec() still returns a record

#### Scenario: Record with blank scenario name
- **WHEN** readProgress reads an otherwise sound record whose spec has a scenario named " "
- **THEN** it returns undefined
