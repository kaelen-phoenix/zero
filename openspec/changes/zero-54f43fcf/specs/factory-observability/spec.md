# Spec Delta

## ADDED Requirements

### Requirement: Index on jobs.finished_at
The store schema MUST create the index jobs_finished on jobs(finished_at) idempotently, and finishedSince SHALL use it.

#### Scenario: plan uses index
- **WHEN** a store is opened and EXPLAIN QUERY PLAN is run for the finishedSince SQL (SELECT * FROM jobs WHERE finished_at >= ? ORDER BY finished_at)
- **THEN** the plan detail mentions the jobs_finished index and not a full SCAN of jobs

#### Scenario: reopen is idempotent
- **WHEN** the same state.db is opened twice
- **THEN** no error is raised and the index exists once

### Requirement: Index on spans.start
The store schema MUST create the index spans_start on spans(start) idempotently, and spansSinceAny SHALL use it.

#### Scenario: plan uses index
- **WHEN** EXPLAIN QUERY PLAN is run for the spansSinceAny SQL (SELECT * FROM spans WHERE start >= ? ORDER BY start, rowid)
- **THEN** the plan detail mentions the spans_start index and not a full SCAN of spans

### Requirement: Bounded approval wait lookup
computeMetrics SHALL read approval spans only from 30 days before `from`, not from the epoch, and MUST still count in humanWaitMin an approval that started before the period and ended inside it.

#### Scenario: approval crossing period start
- **WHEN** an approval span starts 2 hours before `from` and ends 1 hour after it, and computeMetrics runs for that period
- **THEN** humanWaitMin is 180

#### Scenario: very old approval ignored
- **WHEN** an approval span started more than 30 days before `from` and ended inside the period
- **THEN** it is not counted in humanWaitMin
