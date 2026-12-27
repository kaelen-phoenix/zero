# Spec Delta

## ADDED Requirements

### Requirement: Columna count y migración
The egress table MUST have a `count` column (INTEGER NOT NULL DEFAULT 1) and a `last_at` column, added by Store.migrate to databases that predate them, and rows already stored MUST count as 1.

#### Scenario: Base anterior
- **WHEN** a state.db created with the old egress schema (no count column) with 3 rows is opened by Store
- **THEN** the column exists and the 3 rows have count 1, and summarizeEgress reports connections 3

#### Scenario: Reabrir
- **WHEN** the migrated database is opened a second time
- **THEN** it opens without error and nothing changes

### Requirement: Fusión de rechazos idénticos
insertEgress SHALL merge a refusal (allowed=0) with no job into the existing row of the same host, port, rule and UTC day (same `at` date), adding to its `count`, bytes and updating `last_at`, and it MUST keep separate rows for refusals with a job, allowed connections, and different hosts, ports, rules or days.

#### Scenario: Ráfaga
- **WHEN** 1000 refusals with distinct ids, host x.test, same rule and no job are inserted on one UTC day
- **THEN** the egress table has one row with count 1000 and summarizeEgress reports blocked 1000 and connections 1000

#### Scenario: Con trabajo
- **WHEN** two identical refusals that carry the same job id are inserted
- **THEN** two rows exist

#### Scenario: Permitidas, otro host, otra regla u otro día
- **WHEN** allowed connections, or refusals differing in host, port, rule or UTC day are inserted
- **THEN** each stays in its own row

#### Scenario: Id repetido
- **WHEN** insertEgress receives an event whose id was already stored
- **THEN** it is skipped, the count does not grow and the returned number of new events excludes it

### Requirement: Resumen en SQL con los mismos totales
summarizeEgress SHALL compute connections, blocked, suspicious and the per-site figures (connections, blocked, suspicious, bytes, jobs, stations, lastAt, last refusal rule and reason, isNew, ordering) with COUNT/SUM/GROUP BY queries that add `count`, and MUST NOT call Store.listEgress.

#### Scenario: Mismos totales
- **WHEN** the data set of the existing egress tests (allowed, blocked and suspicious events, several jobs and stations, one site with 2 MB uploaded) is summarized
- **THEN** every field of the EgressSummary equals what the previous row-by-row implementation returned, with sites ordered by suspicious, blocked, connections, host

#### Scenario: Sin listEgress
- **WHEN** summarizeEgress runs with Store.listEgress spied on
- **THEN** the spy is never called

#### Scenario: Filtros
- **WHEN** summarizeEgress is given job, from and to filters
- **THEN** only matching rows are counted, with merged rows weighted by count

### Requirement: Sospechosos de un trabajo por consulta
The runner's suspicious check (egressStop) SHALL obtain the job's `suspicious` refusals with seq greater than the approved egressSeq through a filtered store query instead of loading and filtering all of the job's rows, and its refusal message and question data (`seq` = highest flagged seq) MUST stay the same.

#### Scenario: Antes y después de lo aprobado
- **WHEN** a job has suspicious refusals with seq below and above approvals.egressSeq
- **THEN** only the ones above are reported, one per site, and the question data seq is the highest of them

#### Scenario: Sin sospechosos
- **WHEN** the job only has allowed or listed refusals
- **THEN** egressStop returns undefined

### Requirement: Los lectores de filas suman count
Every consumer that counted egress rows SHALL use `count`, and EgressRow MUST expose `count` (and `lastAt`) so listEgress callers can weigh a merged row.

#### Scenario: Totales del briefing y status
- **WHEN** a burst of 50 identical job-less refusals is stored and the briefing, zero status or the job's egress report are built
- **THEN** they show 50 blocked connections, the same as 50 separate rows would have shown

### Requirement: Suite en verde
After the change, `npm run typecheck`, the egress, box, metrics and store tests, and the full `npm test` MUST pass, and the tests that were failing MUST be named in the build report.

#### Scenario: Los 4 tests
- **WHEN** the filtered run `npx vitest run test/` for egress, box, metrics and store is executed and then `npm test`
- **THEN** zero tests fail and the previously failing 4 tests (in 3 files) are listed as passing
