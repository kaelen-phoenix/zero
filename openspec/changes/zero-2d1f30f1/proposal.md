# Proposal

## Why

Tres mejoras para que la fábrica no pierda trabajo. (1) Si al actualizar una solicitud de cambio con la rama base dos migraciones de base de datos usan el mismo número (por ejemplo dos 0122_*.sql), la fábrica renombra la de la solicitud con la siguiente versión libre (o con fecha y hora si las migraciones del proyecto se nombran así), en vez de fallar o dejar dos con la misma versión. (2) En el archivo de la fábrica, cada línea puede tener `protectedApprovals`, una lista de rutas protegidas (por ejemplo `.github/workflows/**`) que se aprueban solas; cada aprobación automática queda en la traza y en el informe del trabajo. Solo la persona responsable puede ponerlo, editando el archivo o desde la terminal; ninguna herramienta del chat lo toca. (3) Cuando un trabajo queda esperando una respuesta, se ve en el estado que muestra el chat remoto y en la notificación de la fábrica, y 12 horas antes de que venza la fábrica lo recuerda una sola vez, para que no se vuelvan a perder trabajos por permisos vencidos.

## What Changes

- Migraciones que no traban la fábrica, permisos permanentes por línea y aviso de permisos pendientes
- Supuesto: Two files with different names but the same number do not make git conflict; the spec treats 'conflict' as any duplicate version in the merged tree plus the add/add case on identical names. Index/journal files (e.g. drizzle meta/_journal.json) are not rewritten: such a conflict still goes to the conflict agent.
- Supuesto: Migration detection is by filename convention (`<digits>_name.sql`, 14-digit timestamps); other layouts (Rails .rb, Flyway V1__x.sql) are not handled in this change.
- Supuesto: The repository has no push-notification mechanism; 'notificaciones' is interpreted as the existing channels (status text read by the chat tools, the issue comment of the waiting job, and the log). A true push to the remote chat is not possible because MCP is pull-based.
- Supuesto: protectedApprovals matches globs case-insensitively like protectedPaths, whereas job approvals stay exact; ALWAYS_PROTECTED (.zero/**) should not be approvable by this setting — assumption: it is ignored for those paths.
- Supuesto: The terminal command name and wording are an assumption; it must be Spanish and not appear among MCP tools (test/core-agnostic and wording tests).
- Supuesto: The config change touches strict zod schemas and lineFromRepo's Omit; existing configs without the key keep working through the default.
- Supuesto: Reminder state is stored per question (askedAt) so a re-asked question gets its own reminder; distributed factories: only the machine that owns the job reminds.

## Capabilities

### New Capabilities

### Modified Capabilities
- `production-line`: Migraciones que no traban la fábrica, permisos permanentes por línea y aviso de permisos pendientes

## Impact

Generado por zero para el trabajo 2d1f30f1.
