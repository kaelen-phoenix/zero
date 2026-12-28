# Tasks

## 1. Implementación

- [ ] 1.1 src/keep-awake.ts: add optional `remote?: boolean` to KeepAwakeInput; in sync, `work = jobs + stations + (remote ? 1 : 0)`; add `remote: boolean` to KeepAwakeState (state() returns it), KeepAwakeView and readKeepAwake (saved.remote === true); update keepAwakeLines to show `(sesión remota)` or `(N trabajo(s) corriendo, sesión remota)`.
- [ ] 1.2 src/daemon.ts holdAwake (~line 296): compute `remote = Boolean(ctx.config.remoteSession?.enabled) && readRemoteState(store)?.status === "running"` (import readRemoteState from remote-session/supervisor.js) and pass it to awake.sync.
- [ ] 1.3 src/remote-session/text.ts: give lidWarning a second param `keepsAwake` (default false); when true return a lid-only message (no 'despierta' request). Pass it from remoteView (new optional param, set in src/app.ts:1028 as config.keepAwake !== "off") and from src/setup.ts:317 (use the chosen keepAwake mode; keep the 'si la máquina se duerme' fallback only when off).
- [ ] 1.4 Tests in test/keep-awake-daemon.test.ts: running (own and adopted) holds with no jobs and status/panel text; stopped, stuck, down, elsewhere and disabled do not hold; off does not hold; jobs+session line. Add lidWarning/remoteView cases (find existing ones in test/remote-session.test.ts) and update any test asserting the old warning.
- [ ] 1.5 Docs: update keepAwake and `zero remoto` paragraphs in README.md and README.es.md identically in structure, and docs/agents/daemon.md keep-awake bullet (and the remote-session notes if present); use 'la persona responsable' wording per test/wording.test.ts.
- [ ] 1.6 Add openspec/changes/zero-2a32eddc/ with proposal.md, tasks.md and specs/factory-daemon/spec.md (MUST/SHALL in Spanish prose); run npx openspec validate --all, npm run typecheck, npm test.
