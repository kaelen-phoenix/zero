# Spec Delta

## ADDED Requirements

### Requirement: Review instructions cover silent failures
agents/review.md MUST contain one bullet about silent failures. It tells the review station that every catch or fallback the change touches has to log the error, rethrow it, or carry a comment that justifies swallowing it. It makes a fallback that changes the result without leaving a trace at least `medium`, and `high` when it hides the failure of a requirement. It exempts paths the repository declares best effort (townhall, log) as long as they still log.

#### Scenario: silent-failure bullet present
- **WHEN** a test reads agents/review.md and finds the line containing "catch"
- **THEN** that line contains "fallback", "log", "rethrow", "comment", "`medium`", "`high`" and "best effort"

### Requirement: Review instructions cover test gaps per scenario
agents/review.md MUST contain one bullet telling the review station to check, for every requirement or scenario in the job's specification, that at least one test would fail if the change were removed, and to cite the scenario when none would.

#### Scenario: test-gap bullet present
- **WHEN** a test reads agents/review.md and finds the line containing "scenario"
- **THEN** that line contains "requirement", "specification", "would fail" and "cite"

### Requirement: Review instructions keep their shape
agents/review.md MUST keep its existing rules and wording pinned by tests (title, "read-only", "The factory checks every citation", "did not touch", "once", `confidence`), stay in English, and grow by at most 6 lines.

#### Scenario: existing pins still pass
- **WHEN** npm test runs test/agents.test.ts after the change
- **THEN** the existing review assertions ('review acota sus hallazgos', 'conserva títulos y reglas esenciales') still pass

#### Scenario: length bounded
- **WHEN** a test counts the lines of agents/review.md
- **THEN** there are at most 18 lines
