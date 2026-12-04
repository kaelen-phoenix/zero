# Tasks

## 1. Etapa 1: Archivar y restaurar desde la terminal

- [x] 1.1 src/config.ts: add `archivedLines` to the schema (entries keep every key), add the duplicate-name checks, and make `findLine` say an archived line is archived and how to restore it.
- [x] 1.2 src/init.ts addLine, src/app.ts addLineEntry/addPackageLine/addSharedLine, and src/coord/lines.ts: refuse or skip names in archivedLines.
- [x] 1.3 New src/line/archive.ts: archiveRefusal, archiveLine (refusals first; move the YAML node to archivedLines with editConfig; stop queued and waiting jobs through finalizeJob; reject pending proposals with no townhall lesson) and restoreLine (move the node back, validated by editFactory).
- [x] 1.4 src/app.ts: leave archived lines' jobs out of status `recent`, leave archived lines out of the default monthlyReport, and still scrub their repos.
- [x] 1.5 src/format.ts formatArchive/formatRestore; src/cli.ts `zero line archive|restore` after openFactory, plus help text.
- [x] 1.6 Tests: test/line-archive.test.ts and test/config.test.ts cases for archive, refusals, restore round-trip, reserved names, the request refusal, status and report.

## 2. Etapa 2: Eliminar una línea del todo

- [ ] 2.1 src/state/store.ts: lineHistoryCounts(line) and deleteLineHistory(line), in one transaction (jobs, their spans, proposals, research notes, kv keys ending in :<jobId> or .<jobId>).
- [ ] 2.2 src/line/archive.ts removeLine(ctx, name, { confirm, say }): say what will be deleted, do nothing when declined, archive first if active, remove from archivedLines, delete the history. Never touch the repo folder or GitHub.
- [ ] 2.3 src/cli.ts `zero line remove <n> [--yes]` with interactiveConfirm, plus help text.
- [ ] 2.4 Tests: confirmed, declined, active line, other lines untouched, repo folder still there.

## 3. Etapa 3: Chat, panel y documentación

- [ ] 3.1 src/app.ts: RemoteAction `zero_line_archive` with describeRemoteAction and confirmRemoteAction cases.
- [ ] 3.2 src/mcp/server.ts: `zero_line_archive` tool (act scope, destructiveHint, refusals answered at once, delicate over remote); update the tool list in test/interface.test.ts.
- [ ] 3.3 Panel: Archivar button on non-package line cards in agentsPage, confirmArchivePage, and POST /lines/archive with two-step confirm redirecting to /agents.
- [ ] 3.4 Tests for the local MCP tool, the held remote action plus its confirmation, and the panel's two-step archive.
- [ ] 3.5 Docs: docs/agents/core.md and docs/agents/panel.md; README.md and README.es.md next to `zero line add`, in both languages with the same structure; run typecheck and tests.
