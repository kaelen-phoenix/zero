# Spec Delta

## Purpose

La pestaña "Sala de control" del panel se refresca cada segundo y hoy lee de la base todos los trabajos de la historia de la fábrica para mostrar solo las últimas 24 horas. Con este cambio lee únicamente los trabajos que tuvieron actividad en esa ventana (creados, terminados o aún abiertos) y busca por id los pocos trabajos más viejos que tienen actividad reciente. Lo que se ve en pantalla no cambia, pero el costo deja de crecer con la historia.

## ADDED Requirements

### Requirement: Bounded job query
The store MUST expose `jobsTouchedSince(since: Date)` returning only jobs whose `created_at` or `finished_at` is at or after `since`, plus every job whose status is queued, running or waiting, ordered like `listJobs` (created_at, rowid ascending).

#### Scenario: old finished job excluded
- **WHEN** the store holds a job created and finished 10 days ago, a job created 1 hour ago, a job created 5 days ago that finished 1 hour ago, and a job created 5 days ago still running, and jobsTouchedSince(now-24h) is called
- **THEN** the result contains the recent, the recently finished and the running job, in creation order, and not the 10-day-old finished job

### Requirement: Control room does not read all history
controlRoomView MUST build its jobs from `jobsTouchedSince` for the 24-hour window and MUST NOT call `listJobs` with `limit: -1`.

#### Scenario: old job not read
- **WHEN** controlRoomView runs with a job finished days ago and a spy on the store's listJobs and getJob
- **THEN** listJobs is not called and getJob is never called with the old job's id, and the old job appears in no event, decision or series

### Requirement: Recent span of older job keeps its line
controlRoomView MUST resolve the line of every in-window span's job, loading with `getJob` only the span job ids missing from the touched jobs, so events keep their `line`.

#### Scenario: station span of pre-window job
- **WHEN** a job was created 3 days ago, is already finished, and has a zero.station.build span that started 2 hours ago
- **THEN** the view has a station event for that job with line equal to the job's line, the series of that line counts the span's attempts/cost as before, and the job itself produces no created/delivered event

### Requirement: View output unchanged
controlRoomView output (events, dots, decisions, series, bus, trace) MUST stay identical to what it produced when reading all jobs.

#### Scenario: existing control-room tests
- **WHEN** test/control-room.test.ts runs after the change
- **THEN** all its existing tests pass without modification
