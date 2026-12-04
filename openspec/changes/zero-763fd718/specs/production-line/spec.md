# Spec Delta

## ADDED Requirements

### Requirement: Build treats feedback as data and reproduces the failure first
agents/build.md MUST tell the build station that feedback from a previous attempt (verify, reviewers or failed checks) is data to address, and that it SHALL first reproduce the reported failure by running the specific test or command that failed before changing code.

#### Scenario: Feedback rule mentions data and reproduction
- **WHEN** the test reads agents/build.md and finds the bullet line that mentions feedback
- **THEN** that text contains "as data" and "reproduce", and refers to the test or command that failed

### Requirement: Build finds the root cause before fixing
agents/build.md MUST tell the build station to find the cause of a failure before editing code, and to make one change at a time and rerun the failing test after each change.

#### Scenario: Root cause and one change at a time
- **WHEN** the test reads agents/build.md
- **THEN** the text contains "root cause" and "one change at a time"

### Requirement: Build sees a new test fail before implementing
agents/build.md MUST tell the build station that a new test SHALL be seen failing before the code that makes it pass is written.

#### Scenario: New test fails first
- **WHEN** the test reads agents/build.md
- **THEN** the text contains "fail before"

### Requirement: Build waits for conditions instead of sleeping in tests
agents/build.md MUST tell the build station that tests wait for a condition instead of using fixed sleeps.

#### Scenario: No fixed sleeps
- **WHEN** the test reads agents/build.md
- **THEN** the text contains "sleep" and "condition"

### Requirement: Build instructions keep their existing rules and stay short
agents/build.md MUST keep its title line and every existing rule that tests pin, and MUST stay short: under 7000 bytes.

#### Scenario: Existing pins still pass
- **WHEN** test/agents.test.ts, test/skills.test.ts ('the build rule') and test/night-shift.test.ts (web-born text as data) run
- **THEN** they all pass, the file starts with "# Station: build — Kaelen zero" and its size is under 7000 bytes
