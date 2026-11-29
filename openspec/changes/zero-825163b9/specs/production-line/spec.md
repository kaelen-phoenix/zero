# Spec Delta

## ADDED Requirements

### Requirement: Declaración del despliegue por línea
The factory file SHALL accept an optional strict `deploy` object on a line with `workflows` (list of GitHub Actions workflow names or file names), `deployments` (list of GitHub deployment environment names), `command` (a shell command) and `timeoutMinutes` (positive, 60 when absent), and validation MUST refuse a `deploy` on a line whose `integrate` is not `pull-request` or that declares none of `workflows`, `deployments` or `command`.

#### Scenario: deploy válido
- **WHEN** a pull-request line declares deploy: { workflows: [deploy.yml] }
- **THEN** the config parses and deploy.timeoutMinutes is 60

#### Scenario: deploy en línea merge
- **WHEN** a line with integrate: merge declares deploy: { command: 'curl -f https://x' }
- **THEN** config validation fails with an issue at lines.<i>.deploy

#### Scenario: deploy vacío
- **WHEN** a pull-request line declares deploy: {}
- **THEN** config validation fails

#### Scenario: línea sin deploy
- **WHEN** a line has no deploy
- **THEN** line.deploy is undefined and nothing else changes

### Requirement: El pull request no cierra el issue en líneas con despliegue
On a line with `deploy`, the pull request body MUST reference the job's issue (its own GitHub issue or its proposal's issue) as `Refs #N` without any GitHub closing keyword, and on a line without `deploy` it SHALL keep `Closes #N` as today.

#### Scenario: con deploy
- **WHEN** deliveryBody is built for a github-issue job #7 on a line with deploy
- **THEN** the body contains `Refs #7` and contains neither `Closes`, `Fixes` nor `Resolves`

#### Scenario: sin deploy
- **WHEN** deliveryBody is built for a github-issue job #7 on a line without deploy
- **THEN** the body contains `\n\nCloses #7\n` exactly as before

### Requirement: Fundir no dice que está resuelto
When the factory merges a pull request of a line with `deploy` (automatic merge or on request), it MUST NOT post the comment that says the change is already in the base branch. The merge outcome SHALL carry `deploy: true`, and its text MUST say that the issue stays open until the deployment is confirmed. Lines without `deploy` keep today's comment and text.

#### Scenario: fusión automática con deploy
- **WHEN** pollMerges merges the pull request of a github-issue job on a line with deploy
- **THEN** the fake MergeApi receives no issue comment containing 'el cambio ya está en la rama base'

#### Scenario: fusión a pedido con deploy
- **WHEN** mergeRequested merges such a pull request
- **THEN** the outcome has merged: true and deploy: true, and formatMerge says the issue stays open until the deployment is confirmed

#### Scenario: sin deploy
- **WHEN** the same merge happens on a line without deploy
- **THEN** the issue receives 'La fábrica fundió <url>: el cambio ya está en la rama base.' as today

### Requirement: Inicio de la espera del despliegue
The runner SHALL mark `delivery.deploy: true` on a pull request it opens on a line with `deploy`. The deploy pass SHALL take every delivered pull-request job of a line with `deploy` whose delivery carries that mark and whose job has an issue to close and no final deploy record. It MUST learn the merge commit from `delivery.commit` or, when missing, from the pull request. Once the pull request is merged, it SHALL store a kv record `deploy:<job>` with the commit, the start time and the deadline (start + timeoutMinutes), and comment once on the issue that the change is in the base branch and that the issue closes when the deployment is confirmed.

#### Scenario: fundido por la fábrica
- **WHEN** the deploy pass runs for a job whose delivery.commit is set
- **THEN** kv deploy:<job> holds status waiting, that commit and a deadline 60 minutes later, and the issue received one comment naming what is awaited

#### Scenario: entregado antes del deploy
- **WHEN** a line gains deploy while a job it delivered before, without the mark, exists
- **THEN** the deploy pass neither calls GitHub for it, writes a record nor comments, and merging it keeps today's comment

#### Scenario: fundido por otra persona
- **WHEN** the job has no delivery.commit and the fake pullRequest says merged with mergeCommitSha abc
- **THEN** the record uses commit abc and delivery.commit is recorded

#### Scenario: todavía abierto
- **WHEN** the pull request is still open
- **THEN** no record is written and no comment is posted

#### Scenario: cerrado sin fundir
- **WHEN** the pull request is closed without merging
- **THEN** the record ends as closed and the issue is neither commented nor closed

#### Scenario: un solo aviso
- **WHEN** the pass runs twice while waiting
- **THEN** the start comment is posted only once

### Requirement: Confirmación del despliegue
The deployment SHALL count as confirmed only when every declared check passes on the merge commit: (1) each workflow's latest run whose name or file name matches, with head_sha the merge commit, completed with success; (2) each environment's latest deployment for that commit has a latest status of success; (3) the command, run in the line's repository with a time limit and at most once every 5 minutes per job, exits 0. Once confirmed, the factory MUST close the issue as completed and comment what confirmed it, and the record SHALL become confirmed.

#### Scenario: todo bien
- **WHEN** the fake DeployApi reports workflow deploy.yml completed success and environment production success for the commit, and the fake command exits 0
- **THEN** the issue is closed with reason completed, one comment lists what confirmed it, and the record status is confirmed

#### Scenario: falta uno
- **WHEN** the workflow succeeded but the production deployment is still pending
- **THEN** the issue is not closed and the record stays waiting with the environment listed as missing

#### Scenario: comando limitado
- **WHEN** the pass runs twice within 5 minutes for a job whose command keeps failing
- **THEN** the injected command runner is called once

### Requirement: Despliegue fallido o vencido queda como traba
When a declared workflow run or deployment ends without success, or the deadline passes before confirmation, the factory MUST leave the issue open and comment once per missing set what is missing: each failed or absent workflow, environment, or the command with its exit code, never its output. The record SHALL become failed (while still before the deadline) or expired (final). A failed record keeps being looked at until the deadline, so a later confirmation still closes the issue.

#### Scenario: workflow falló
- **WHEN** workflow deploy.yml's latest run for the commit completed with failure
- **THEN** the issue is not closed, it receives one comment naming deploy.yml and its run url, and the record status is failed

#### Scenario: se arregla a tiempo
- **WHEN** after that, before the deadline, a rerun of deploy.yml completes with success
- **THEN** the issue is closed as completed and the record becomes confirmed

#### Scenario: no llegó a tiempo
- **WHEN** the deadline passes with the command still failing
- **THEN** the record is expired, the issue stays open with a comment naming the command and its exit code, and the command output does not appear in any comment

#### Scenario: sin repetir
- **WHEN** the pass runs again with the same missing set
- **THEN** no new comment is posted

### Requirement: Visibilidad de la espera y de la traba
factoryStatus SHALL list each waiting, failed or expired deploy record (expired ones within the last FAILED_DAYS) as `deploys` with job, pull request url, status and what is missing. formatStatus and the panel summary MUST show one line per record. collectJams MUST add a jam of kind `deploy` for each failed or expired record of the line.

#### Scenario: estado
- **WHEN** a deploy record is failed with deploy.yml missing
- **THEN** formatStatus output contains a line with the pull request url, the job id and deploy.yml, and the panel summary HTML contains the same url

#### Scenario: traba
- **WHEN** collectJams runs for the line with an expired deploy record
- **THEN** it returns a jam with kind deploy, id deploy:<job> and text naming what is missing

#### Scenario: esperando no es traba
- **WHEN** the record is waiting
- **THEN** collectJams returns no deploy jam for it

### Requirement: Pase del daemon
The daemon SHALL run the deploy pass on its own GitHub pass `deploys` every INTAKE_MS, only when some line declares `deploy`, using signed real adapters. The pass MUST log and contain failures per job, and stop on GitHub limits as the merges pass does.

#### Scenario: sin líneas con deploy
- **WHEN** no line declares deploy and the daemon runs once with fake adapters
- **THEN** the injected deploy API is never called

#### Scenario: con deploy
- **WHEN** a line declares deploy and the daemon runs once with injected fakes
- **THEN** the deploy pass runs and writes the record

#### Scenario: error de un trabajo
- **WHEN** the fake DeployApi throws for one job
- **THEN** the other jobs are still processed and nothing is thrown
