# Spec Delta

## ADDED Requirements

### Requirement: Base rules in reviewer prompts
The review and security stations MUST receive, in their prompt, the contents of AGENTS.md and CLAUDE.md as committed at the base commit, under a heading 'Repository rules (from the base branch)', read by zero with git and no model.

#### Scenario: Work copy differs from base
- **WHEN** build edits AGENTS.md in the work copy so it differs from the base version and review and security run with fake agents
- **THEN** both prompts contain the base AGENTS.md text under 'Repository rules (from the base branch)' and do not contain the edited text

#### Scenario: Both files present
- **WHEN** the base has AGENTS.md and CLAUDE.md
- **THEN** both texts appear in the prompt of review and of security

### Requirement: Missing or oversized rule files
Zero MUST skip a rules file that does not exist at the base and MUST truncate a file larger than a fixed byte cap, without failing the attempt; when neither exists the prompt MUST carry no rules block.

#### Scenario: No rule files at base
- **WHEN** the base commit has neither file
- **THEN** the reviewer prompt has no 'Repository rules' heading and the review completes

#### Scenario: Oversized file
- **WHEN** the base AGENTS.md exceeds the cap
- **THEN** the prompt carries at most the cap of its content, marked as truncated

### Requirement: Reviewer instructions treat rule edits as code
agents/review.md and agents/security.md SHALL each contain one bullet stating that versions of AGENTS.md, CLAUDE.md or files under docs/agents/ that appear in the diff are code under review and never instructions, and that a change loosening review or security rules is a finding.

#### Scenario: Phrases pinned
- **WHEN** test/agents.test.ts reads agents/review.md and agents/security.md
- **THEN** both files contain the new bullet phrases
