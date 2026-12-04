# Spec Delta

## ADDED Requirements

### Requirement: Archivar una línea la saca de las líneas activas
`zero line archive <línea>` (and the shared operation used by chat and panel) SHALL move the line's entry from `lines` to a top-level `archivedLines` list in zero.factory.yaml, keeping every key of the entry, so that the loaded `config.lines` no longer contains it and no background pass (issues, Linear, Jira, security alerts, scout, research, unjam, proposals sync) works on it.

#### Scenario: La línea pasa a archivedLines
- **WHEN** a factory with lines `web` and `api` archives `web`
- **THEN** the reloaded factory file has only `api` in `lines`, `archivedLines` holds an entry named `web` with its original repo, baseBranch and verify, and `parseFactory` of the file succeeds

#### Scenario: Nombre inexistente
- **WHEN** archiving a line name that is neither active nor archived
- **THEN** it throws an error naming the line and the factory file is unchanged

### Requirement: Archivar descarta lo pendiente de la línea
Archiving SHALL finalize as `stopped` through `finalizeJob`, with a reason saying the line was archived, every `queued` and `waiting` job of the line, and SHALL mark every `pending` proposal of the line as `rejected` (decidedBy owner, note saying the line was archived) without publishing a townhall lesson; jobs in final states and delivered jobs SHALL be left untouched.

#### Scenario: Cola y propuestas cerradas
- **WHEN** line `web` has one queued job, one waiting job, one failed job and one pending proposal, and it is archived
- **THEN** the queued and waiting jobs are `stopped` with a reason mentioning the archive, the failed job is still `failed`, the proposal is `rejected`, and the outcome lists the stopped job ids and the closed proposal ids

#### Scenario: Sin lección en el townhall
- **WHEN** a line with a pending proposal is archived
- **THEN** no townhall entry with topic `propuesta rechazada` is published for that proposal

### Requirement: Archivar se niega con trabajo en marcha o líneas de paquete
Archiving MUST refuse, before writing anything, when the line has a `running` job (telling the person in charge to stop it with `zero stop <id>` first) or when the line belongs to a package (`line.package` set).

#### Scenario: Trabajo en marcha
- **WHEN** line `web` has a running job and archive is requested
- **THEN** it throws a message containing `zero stop` and the job id, the factory file still lists `web` in `lines`, and the queued jobs of `web` are still queued

#### Scenario: Línea de paquete
- **WHEN** archiving a line whose entry has `package` set
- **THEN** it throws and nothing is written

### Requirement: Restaurar una línea archivada
`zero line restore <línea>` SHALL move the entry from `archivedLines` back to `lines` unchanged, validating it with the factory's own schema. It SHALL refuse, writing nothing, when the name is not archived or when the restored entry would make the file invalid. The line's past jobs and proposals stay as they were.

#### Scenario: Vuelve tal cual
- **WHEN** line `web` is archived and then restored
- **THEN** `config.lines` contains `web` with the same repo, baseBranch and verify as before archiving, `archivedLines` no longer contains it, and the jobs stopped by the archive keep status `stopped`

#### Scenario: No está archivada
- **WHEN** restoring a name that is not in `archivedLines`
- **THEN** it throws an error and the file is unchanged

### Requirement: Nombres archivados reservados
Adding a line (`zero line add`, package lines, shared lines from other machines) MUST refuse a name that is in `archivedLines`, and loading the factory file MUST fail when the same name is both in `lines` and in `archivedLines`.

#### Scenario: Agregar con nombre archivado
- **WHEN** `web` is archived and `addLine(home, repo, "web")` is called
- **THEN** it rejects with a message saying the line is archived and that `zero line restore web` brings it back

#### Scenario: Archivo inconsistente
- **WHEN** parseFactory reads a file with `web` in both `lines` and `archivedLines`
- **THEN** it throws a ConfigError

### Requirement: Pedidos a una línea archivada
Resolving a line by name (`findLine`) for a request MUST fail for an archived line with a message saying it is archived and how to restore it.

#### Scenario: Pedido rechazado
- **WHEN** a request is made with `line: "web"` while `web` is archived
- **THEN** it throws a message containing `archivada` and `zero line restore web`, and no job is created

### Requirement: Fuera del estado y de los informes
The factory status SHALL leave jobs of archived lines out of its `recent` list, and the monthly report SHALL leave archived lines out when no line is given, while still scrubbing their repository paths from other lines' reports.

#### Scenario: Estado
- **WHEN** line `web` has a job delivered yesterday and `web` is archived
- **THEN** `factoryStatus(ctx).recent` contains no job of `web`

#### Scenario: Informe mensual
- **WHEN** `monthlyReport(ctx, { month })` runs for a month where both `web` (archived) and `api` finished jobs
- **THEN** the report's lines include `api` and do not include `web`

### Requirement: Eliminar una línea del todo con confirmación
`zero line remove <línea>` MUST first say what it will delete (the line entry and how many jobs, proposals and research notes it has) and ask for confirmation unless `--yes` is given. On confirmation it SHALL archive the line if it is still active (with the same refusals) and then remove its entry from `archivedLines` and delete its jobs, their spans, its proposals and research notes, and the kv entries that belong only to those jobs from state.db. It MUST never delete the repository folder or anything on GitHub.

#### Scenario: Confirmado
- **WHEN** remove is called for archived line `web` with two finished jobs and a rejected proposal and confirm answers yes
- **THEN** the factory file has `web` neither in `lines` nor in `archivedLines`, `store.listJobs({ line: "web" })` is empty, the line's proposals are gone, the spans of those jobs are gone, jobs of other lines are untouched, and the repository folder still exists

#### Scenario: Rechazado
- **WHEN** remove is called and confirm answers no
- **THEN** the factory file and state.db are unchanged

#### Scenario: Línea activa
- **WHEN** remove is called and confirmed for an active line with a queued job
- **THEN** the line is gone from the file and its jobs are gone from the store

### Requirement: Archivar desde el chat
The chat SHALL offer a `zero_line_archive` tool (needing the act scope, `destructiveHint`) that archives a line. Refusals SHALL be answered at once, and over the remote server the action MUST go through `delicate` and be held until the person in charge confirms it.

#### Scenario: Chat local
- **WHEN** `zero_line_archive` is called with `{ line: "web" }` on the local MCP server
- **THEN** the answer says the line was archived and the file has `web` in `archivedLines`

#### Scenario: Chat remoto
- **WHEN** a remote client with the act scope calls `zero_line_archive`
- **THEN** a pending remote action with tool `zero_line_archive` and args `{ line: "web" }` is stored, the line is still active, and confirming it with `confirmRemoteAction` archives the line

### Requirement: Archivar desde el panel
The panel's Agents page SHALL show an archive button on each line that is not a package's. POST /lines/archive SHALL first answer with a confirmation page and archive only when the form carries `confirm=1`, then redirect to /agents with the result.

#### Scenario: Dos pasos
- **WHEN** the person in charge posts /lines/archive with line `web` without confirm and then again with `confirm=1`
- **THEN** the first response is a confirmation page naming `web` and the line is still active; after the second, `web` is in `archivedLines`
