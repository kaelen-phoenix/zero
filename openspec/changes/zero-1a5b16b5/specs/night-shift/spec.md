# Spec Delta

## Purpose

The night shift will stop proposing new work on a line while that line already has too many proposals waiting for your decision (10 by default). You can change that limit for the whole factory with `nightShift.maxPendingProposals`, or for one line with `lines[].nightShift.maxPendingProposals`. While the limit is reached, scout does not call the model on that line, so it spends nothing. The log says why it skipped the line. Proposals from the unjam station do not count toward the limit and are never held back by it. Once you approve or reject enough proposals to go back under the limit, scout proposes again on its next pass. The option is documented in both READMEs and in the night-shift area file.

## ADDED Requirements

### Requirement: Pending-proposal cap setting
The factory file SHALL accept an optional integer `nightShift.maxPendingProposals` (minimum 0, default 10) and an optional integer `lines[].nightShift.maxPendingProposals` (minimum 0). A line's own value MUST take precedence over the global one, and `lines[].nightShift.autonomy` MUST become optional so a line can set only the cap.

#### Scenario: Default
- **WHEN** parseFactory("") is called
- **THEN** cfg.nightShift equals { autonomy: 'propose', maxAutoJobsPerDay: 3, maxPendingProposals: 10 }

#### Scenario: Per-line override
- **WHEN** The global nightShift.maxPendingProposals is 10 and a line declares nightShift: { maxPendingProposals: 2 } without autonomy
- **THEN** the file parses, that line's effective cap is 2, its autonomy falls back to the global one, and a line without its own value has an effective cap of 10

#### Scenario: Invalid value
- **WHEN** nightShift.maxPendingProposals is -1 or 1.5
- **THEN** parseFactory throws a validation error

### Requirement: Scout skips the model at the cap
scoutLine MUST count the line's proposals with status `pending`, leaving out those with origin `unjam`. When that count is greater than or equal to the line's effective cap, scoutLine MUST NOT call the agent runner, MUST store no proposal, MUST log the reason with the line, the count and the cap, and MUST return 0.

#### Scenario: Cap reached
- **WHEN** A line with cap 2 has 2 pending scout proposals and scoutLine runs with a fake scout agent that would return proposals
- **THEN** the scout agent is never invoked, scoutLine returns 0 and the line still has exactly 2 proposals

#### Scenario: Below the cap
- **WHEN** The same line has 1 pending proposal and scoutLine runs
- **THEN** the scout agent is invoked once and its accepted proposals are stored

#### Scenario: Decided proposals do not count
- **WHEN** A line with cap 2 has 2 rejected or approved proposals and no pending ones
- **THEN** the scout agent is invoked

#### Scenario: Cap 0
- **WHEN** The effective cap is 0 and the line has no pending proposals
- **THEN** the scout agent is not invoked and scoutLine returns 0

### Requirement: Unjam proposals are exempt
Proposals with origin `unjam` MUST NOT count toward the cap, and the unjam station's proposals MUST NOT be held back by the cap.

#### Scenario: Unjam pending do not count
- **WHEN** A line with cap 2 has 2 pending proposals with origin 'unjam' and no other pending ones
- **THEN** scoutLine invokes the scout agent

#### Scenario: Unjam still opens proposals
- **WHEN** A line is at or over its cap and unjamLine diagnoses a fix cause
- **THEN** the unjam proposal is still created as before

### Requirement: Scout resumes after decisions
Once the person in charge approves or rejects enough of a line's pending proposals for the count to drop below the cap, the next scout run on that line SHALL call the agent again.

#### Scenario: Resume after reject
- **WHEN** A line at its cap of 2 has one of its pending proposals rejected with rejectProposal, and scoutLine runs again
- **THEN** the scout agent is invoked

### Requirement: Documentation
README.md and README.es.md MUST document `nightShift.maxPendingProposals` and the per-line override in the night-shift YAML example and its explanation, keeping the same structure and code blocks in both. docs/agents/night-shift.md MUST describe the gate.

#### Scenario: READMEs mention the option
- **WHEN** test reads README.md and README.es.md
- **THEN** both contain 'maxPendingProposals', and test/docs.test.ts still passes
