# Spec Delta

## ADDED Requirements

### Requirement: Start date of a cause's streak
When it stores a diagnosis, the unjam station SHALL keep in each cause a `since` (ISO 8601) with the time of the first diagnosis of its streak, following the same normalized-title rule as `seen`: a cause that was not in the line's earlier diagnosis gets the time of the current one, and a cause that was in it keeps the earlier cause's `since`.

#### Scenario: New cause
- **WHEN** a line without an earlier diagnosis is diagnosed at T1 with cause A
- **THEN** the stored cause A has `seen` 1 and `since` equal to T1

#### Scenario: Streak goes on
- **WHEN** the line is diagnosed at T1, T2 and T3 and every diagnosis has cause A, with its title differing only in case or spaces
- **THEN** the cause stored at T3 has `seen` 3 and `since` equal to T1

#### Scenario: Streak is cut
- **WHEN** cause A is in the diagnosis of T1, missing from the one of T2 and back in the one of T3
- **THEN** the cause stored at T3 has `seen` 1 and `since` equal to T3

### Requirement: No invented date for older streaks
A cause that continues a streak whose earlier stored cause has no `since` MUST be stored without `since`, while its `seen` keeps counting.

#### Scenario: Diagnosis stored before this change
- **WHEN** the earlier diagnosis has cause A with `seen` 54 and no `since`, and the line is diagnosed again with cause A
- **THEN** the stored cause A has `seen` 55 and no `since`

#### Scenario: Older streak that is cut
- **WHEN** a cause without `since` is missing from one diagnosis and appears again in a later one at T
- **THEN** the stored cause has `seen` 1 and `since` equal to T

### Requirement: Streak in the jam view
`jamViews` SHALL copy a cause's `seen` and `since` to its `JamView` when the stored cause has them, and MUST leave out each one that is absent.

#### Scenario: Both stored
- **WHEN** the stored cause has `seen` 55 and a `since`
- **THEN** its entry in `factoryStatus(ctx).jams` has the same `seen` and `since`

#### Scenario: None stored
- **WHEN** the stored cause has neither `seen` nor `since`
- **THEN** its entry in `factoryStatus(ctx).jams` has neither key

### Requirement: Streak text in the jam line
For a jam with `seen` of 2 or more, `jamLine` SHALL include, after the kind of cause and before the job, the proposal or what is missing, the segment `desde el <YYYY-MM-DD>, <seen> revisiones seguidas`, with `since` as a calendar date in the machine's local time, or only `<seen> revisiones seguidas` when there is no `since`.

#### Scenario: With a date
- **WHEN** a machine cause with 1 jam, `seen` 55, a `since` at local noon of 2026-12-02 and a todo is shown
- **THEN** the line contains `1 traba · máquina · desde el 2026-12-02, 55 revisiones seguidas · qué falta:`

#### Scenario: Without a date
- **WHEN** the same cause has `seen` 55 and no `since`
- **THEN** the line contains `máquina · 55 revisiones seguidas · qué falta:` and does not contain `desde el`

#### Scenario: Local date near midnight
- **WHEN** `since` is the ISO time of 23:30 local time on 2026-12-02
- **THEN** the line says `desde el 2026-12-02`

#### Scenario: Same text everywhere
- **WHEN** a stored cause has `seen` 2 and a `since`
- **THEN** `formatStatus`, the panel's `overviewPage`, the control room's jam alert and the briefing all contain the same streak segment

### Requirement: New jams read as before
For a jam whose `seen` is 1 or absent, `jamLine` MUST return the same text as before this change, without a date or a number of reviews.

#### Scenario: First review
- **WHEN** a jam has `seen` 1 and a `since`
- **THEN** its line contains neither `desde el` nor `revisi`, and is equal to the line of the same jam without `seen` and `since`

#### Scenario: Jam without a diagnosis
- **WHEN** the jam comes from a stuck remote session, which has neither `seen` nor `since`
- **THEN** its line contains neither `desde el` nor `revisi`
