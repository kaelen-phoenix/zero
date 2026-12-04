# Spec Delta

## ADDED Requirements

### Requirement: Build mantiene AGENTS.md corto y correcto
agents/build.md MUST contain one bullet line (starting with "- ") that mentions AGENTS.md and tells build to change it only when something the code does not show changes (guarantees, conventions, the only place where some logic lives), to replace or delete outdated text before adding new text, and not to describe implementation details that can be read in the code.

#### Scenario: La regla de AGENTS.md está en build
- **WHEN** a test reads agents/build.md and finds the line that starts with "- " and contains "AGENTS.md"
- **THEN** that line exists and contains "the code does not show", "guarantees", "conventions", "replace or delete" and "implementation details"

### Requirement: Build cambia los README de cada idioma juntos
agents/build.md MUST tell build that when a change touches the documentation, the README of every language the repository keeps (such as README.md and README.es.md) SHALL be changed together.

#### Scenario: Los README van juntos
- **WHEN** a test reads the agents/build.md bullet that contains "AGENTS.md"
- **THEN** it contains "README.md", "README.es.md" and "together"

### Requirement: Review reporta AGENTS.md desactualizado como hallazgo bajo
agents/review.md MUST contain one bullet line that tells review to report a description in AGENTS.md that contradicts the diff as a finding of severity `low`.

#### Scenario: La regla está en review
- **WHEN** a test reads agents/review.md and finds the line that starts with "- " and contains "AGENTS.md"
- **THEN** that line exists and contains "contradicts", "diff" and "`low`"

### Requirement: Las instrucciones conservan sus reglas y su tamaño
After the change, agents/build.md MUST stay under 7000 bytes and agents/build.md and agents/review.md MUST keep every phrase the existing tests in test/agents.test.ts, test/skills.test.ts and test/night-shift.test.ts check, with those tests unchanged and passing.

#### Scenario: Tests existentes sin cambios
- **WHEN** npm test runs test/agents.test.ts, test/skills.test.ts and test/night-shift.test.ts without modifying their existing assertions
- **THEN** all pass, including the check that agents/build.md is under 7000 bytes
