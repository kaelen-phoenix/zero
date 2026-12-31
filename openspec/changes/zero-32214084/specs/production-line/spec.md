# Spec Delta

## ADDED Requirements

### Requirement: Screenshots checked on disk
After a ui report passes the path check, zero SHALL keep in its `screenshots` only the entries that exist on disk as a regular, non-empty file whose real path, links resolved, is inside the real path of the job's screenshot folder (`jobs/<job>/ui` in ZERO_HOME), preserving their order and original text; a file system error while checking an entry MUST count that entry as not found and MUST NOT throw.

#### Scenario: real screenshot kept
- **WHEN** the report lists a non-empty file that exists in the job's ui folder
- **THEN** review's prompt lists that path and has no note about screenshots not found

#### Scenario: missing file
- **WHEN** the report lists `a.png` under the ui folder and nobody created it
- **THEN** the path is removed from the report and counted as not found

#### Scenario: empty file
- **WHEN** the report lists a zero-byte file in the ui folder
- **THEN** the path is removed from the report and counted as not found

#### Scenario: folder instead of a file
- **WHEN** the report lists a subfolder of the ui folder
- **THEN** the path is removed from the report and counted as not found

#### Scenario: link that leaves the folder
- **WHEN** the report lists a symbolic link in the ui folder that points to a non-empty file outside it (test skipped where the system does not allow creating the link)
- **THEN** the path is removed from the report and counted as not found

### Requirement: Review told about screenshots not found
When at least one declared screenshot was removed, the ui block of review's prompt MUST state how many were declared and not found, as zero's own statement outside the JSON of the untrusted report and without repeating the removed paths; when none was removed, the block MUST NOT carry that statement.

#### Scenario: mixed report
- **WHEN** the report lists one valid screenshot and two that do not pass the check
- **THEN** review's prompt contains the valid path, contains neither of the two removed paths, and says that 2 declared screenshots were not found

#### Scenario: report without screenshots
- **WHEN** the report lists no screenshots
- **THEN** review's prompt contains the ui report and no statement about screenshots not found

### Requirement: Rest of the ui report kept without another run
Removing screenshots MUST NOT invalidate the report: its summary, console errors, missing elements and accessibility violations SHALL reach review unchanged, and the ui agent MUST NOT be run again for that reason, even when every screenshot was removed.

#### Scenario: all screenshots missing
- **WHEN** the first report has the console error `boom` and its only screenshot does not exist
- **THEN** the ui agent ran exactly once, review's prompt contains `boom` and the untrusted data label, it does not say the ui check could not be completed, and the job is delivered

### Requirement: Screenshots not found recorded in the span
The `zero.station.ui` span of a run that ends with a usable report SHALL carry the numeric attribute `zero.ui.screenshots_missing` with the number of screenshots removed, 0 when none was.

#### Scenario: some removed
- **WHEN** a report with one valid screenshot and two that do not pass the check is accepted
- **THEN** the job's `zero.station.ui` span has `zero.ui.screenshots_missing` equal to 2

#### Scenario: none removed
- **WHEN** a report whose only screenshot is a real file is accepted
- **THEN** the job's `zero.station.ui` span has `zero.ui.screenshots_missing` equal to 0

### Requirement: Path outside the folder still invalidates the report
A report that declares a screenshot whose written path is not absolute or is outside the job's screenshot folder MUST still be treated as invalid as a whole, as before this change, whether or not the file exists.

#### Scenario: existing file outside
- **WHEN** both tries of the ui agent report an absolute path to an existing non-empty file outside the ui folder
- **THEN** the ui agent ran twice and review's prompt says the ui check could not be completed

### Requirement: Screenshot check documented
The `stations.ui` section of README.md and README.es.md and the `src/line/ui.ts` entry of docs/agents/production-line.md SHALL say that zero removes from the report the screenshots it does not find on disk and tells review how many.

#### Scenario: both READMEs and the area file
- **WHEN** test/docs.test.ts reads the `stations.ui` section in each language and the `src/line/ui.ts` entry of docs/agents/production-line.md
- **THEN** each one contains the agreed phrase about screenshots not found on disk, in its own language
