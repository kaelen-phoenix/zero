# Proposal

## Why

Vas a poder archivar una línea con `zero line archive <línea>`, desde el chat o desde el panel (pestaña Agentes, con confirmación). Una línea archivada deja de tomar trabajo nuevo, issues, alertas y turno noche. Sus trabajos en cola o esperando respuesta se detienen y sus propuestas pendientes se cierran. Deja de aparecer en el estado y en los informes mensuales. Su historial queda guardado: con `zero line restore <línea>` vuelve tal como estaba. Con `zero line remove <línea>` se elimina del todo: sale del archivo de la fábrica y se borra su historial en la fábrica. Antes de borrar, zero te dice qué va a borrar y te pide confirmación (o `--yes`). Nunca toca la carpeta del repositorio ni GitHub. La pausa de líneas todavía no existe en el código, así que el archivado no depende de ella.

## What Changes

- Archive, restore and remove lines
- Supuesto: The line pause from job 835a297b does not exist in the code (no per-line gate, no pause key), so archiving cannot share its mechanism. If pause lands later, it will gate lines inside `config.lines`, while archive takes the line out of the list.
- Supuesto: Order of operations: the factory file is written before queued jobs are stopped. A daemon still on the previous config could pick a queued job of the line between its reload and the archive. The job runs once, and the next archive or remove call refuses while it is running.
- Supuesto: Delivered jobs with open pull requests are left as they are. Automerge tolerates a missing line, so a pull request already approved could still merge, and their branches and PRs are not closed. The person in charge can discard them with `zero descartar`.
- Supuesto: GitHub issues of pending proposals that were published are not closed when the proposal is rejected by archiving, because syncProposalIssues only walks active lines.
- Supuesto: Distributed factory: the archive only lives in this machine's factory file. The line's record on the shared coordination repository stays, and other machines that already cloned it keep it. This machine stops publishing it and will not re-clone an archived name.
- Supuesto: Remove deletes kv keys by matching the suffix `:<jobId>` or `.<jobId>`. Line-keyed kv entries (for example `unjam:<line>`, `scout:<line>`) are left and are harmless. Townhall notes and egress rows that mention the line or its jobs are not deleted.
- Supuesto: The archivedLines entries are kept as written and are not fully validated until restore, so a restore can fail if the schema changed in between. It writes nothing in that case and says why.

## Capabilities

### New Capabilities

### Modified Capabilities
- `factory-config`: Archive, restore and remove lines

## Impact

Generado por zero para el trabajo 738edc4d.
