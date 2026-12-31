# Spec Delta

## ADDED Requirements

### Requirement: Screenshot folder per ui attempt
Each run of the ui station SHALL ask its agent to save screenshots under a folder that belongs to the current attempt, `<ZERO_HOME>/jobs/<job>/ui/<attempt>`, created before the agent starts, and MUST leave the folders of the job's other attempts untouched.

#### Scenario: two attempts
- **WHEN** review rejects the first attempt of a job that changes a .tsx file, and the ui agent runs again in the second attempt
- **THEN** the first ui prompt names jobs/<job>/ui/1 and the second names jobs/<job>/ui/2, and both folders exist when their agent starts

#### Scenario: earlier screenshots stay on disk
- **WHEN** the ui agent saves a screenshot in the first attempt and the job is delivered in the second
- **THEN** the first attempt's file is still in jobs/<job>/ui/1 with the same content

### Requirement: Empty screenshot folder at the start of a ui run
The ui station MUST empty the current attempt's screenshot folder before it launches the agent, so that a resumed attempt starts without the files of its interrupted run.

#### Scenario: resumed attempt
- **WHEN** a job is interrupted after its ui agent saved a screenshot in jobs/<job>/ui/1, and the same attempt is resumed and runs the ui station again
- **THEN** the ui prompt names jobs/<job>/ui/1 again and that folder exists and has no entries when the agent starts

### Requirement: Screenshots of another attempt invalidate the ui report
A ui report that lists a screenshot outside the current attempt's folder, including one in another attempt's folder of the same job, MUST be treated as invalid and MUST NOT reach review.

#### Scenario: screenshot of the previous attempt
- **WHEN** in the second attempt the ui agent returns, in both tries, a report that names an existing file of jobs/<job>/ui/1
- **THEN** the ui agent runs twice in that attempt, the second attempt's review prompt has no ui report and does not contain that path, and it says the ui check could not be completed

#### Scenario: screenshot of the current attempt
- **WHEN** in the second attempt the ui agent saves a file in jobs/<job>/ui/2 and names it in its report
- **THEN** the second attempt's review prompt contains the ui report with that path

### Requirement: Screenshot folder that cannot be prepared
When the current attempt's screenshot folder cannot be emptied or created, the ui station MUST NOT launch its agent, MUST log a warning, and the line SHALL go on to review with the note that the ui check could not be completed, without failing the attempt for that reason.

#### Scenario: folder blocked
- **WHEN** jobs/<job>/ui already exists as a regular file and the change touches a .css file
- **THEN** no ui agent runs, review's prompt says the ui check could not be completed, and the job is delivered in its first attempt

### Requirement: Per-attempt screenshot folder documentation
Both READMEs and docs/agents/production-line.md MUST say that each attempt has its own screenshot folder, emptied before the agent starts, and that a report naming a screenshot of another attempt is not used.

#### Scenario: docs test
- **WHEN** test/docs.test.ts reads the `stations.ui` section of README.md and README.es.md and the src/line/ui.ts entry of docs/agents/production-line.md
- **THEN** README.md contains `jobs/<job>/ui/<attempt>`, README.es.md contains `jobs/<trabajo>/ui/<intento>`, and the area file contains `ui/<attempt>`
