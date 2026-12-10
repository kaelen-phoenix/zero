# Spec Delta

## Purpose

El PR #360 no se funde porque un test nuevo, el de las respuestas de trabajos (test/answer.test.ts), todavía usa el nombre viejo "night-shift" como origen de un trabajo. Con el cambio, ese test usa el nombre nuevo "initiative". No cambia ningún comportamiento. Después de eso, el typecheck y los tests pasan y el #360 puede fundirse.

## ADDED Requirements

### Requirement: Answer test uses the new source kind
test/answer.test.ts MUST build the job source with kind "initiative" and MUST NOT use the retired kind "night-shift" as a Job source, so that the project typechecks.

#### Scenario: typecheck passes
- **WHEN** `npm run typecheck` runs on the #360 branch with the test updated
- **THEN** it exits 0 with no TS2322 error in test/answer.test.ts

#### Scenario: no stale source in tests
- **WHEN** test/ is searched for `kind: "night-shift"` used as a Job source, excluding tests of the legacy wire name or the migration
- **THEN** no match is found

### Requirement: Behaviour unchanged
The change SHALL touch only tests and wording and SHALL keep the existing behaviour: the answer test still checks the message for an initiative job with a branch, and the whole suite stays green.

#### Scenario: suite green
- **WHEN** `npm test` and `npx openspec validate --all` run on the branch
- **THEN** all pass
