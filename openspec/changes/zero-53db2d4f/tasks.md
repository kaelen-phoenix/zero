# Tasks

## 1. Implementación

- [ ] 1.1 Add `keepAwake` (enum working|always|off, default working) and `keepAwakeLid` (boolean, default false) with doc comments to the factory schema in src/config.ts.
- [ ] 1.2 Create src/keep-awake.ts: pure `keepAwakeCommand(platform, pid, lid)` (darwin caffeinate, win32 PowerShell + SetThreadExecutionState, linux systemd-inhibit over `tail --pid=<pid> -f /dev/null`); `createKeepAwake({spawn, platform, pid, inContainer, onState})` controller with `update({mode, lid, jobs})` and `release()`; ENOENT/error handling to an `unavailable` state recorded once; `keepAwakeState` stored in kv `keep-awake` (holding, jobs, reason, since).
- [ ] 1.3 Wire it in src/daemon.ts factoryLoop: update each tick with running.size plus in-progress package passes (scheduling, demanding, busyRunning), read mode from ctx.config so reloads apply, release in the finally/exit path, injectable `DaemonOptions.keepAwake` spawner; off in `once` runs unless injected.
- [ ] 1.4 Add `keepAwake` (state, jobs count, mode, lid, platform note) to FactoryStatus in src/app.ts storedStatus, reading kv and treating a stale or dead daemon as not holding; add `setKeepAwake(ctx, mode)` validating the value and using editConfig.
- [ ] 1.5 Show the lines in formatStatus (src/format.ts) and the panel overview (src/panel/html.ts), including the lid warning for macOS/Windows, the distributed-factory note and the keepAwakeLid heat warning; add a POST /keep-awake route in src/panel/server.ts with a small form.
- [ ] 1.6 Add the keepAwake question to src/setup.ts (skipped in a container, written via editFactory, SetupDeps choice injected).
- [ ] 1.7 Tests: test/keep-awake.test.ts (command per platform, working start/stop with fake spawner, always/off, ENOENT no-op, container, helper killed on release and on daemon end, helper bound to pid), plus additions to setup-wizard, status and panel tests and a config schema test.
- [ ] 1.8 Document in README.es.md and README.md (same structure and code blocks, container note: host's responsibility), and in docs/agents/daemon.md and docs/agents/core.md/panel.md; add an openspec change under openspec/changes/ and run `npx openspec validate --all`, typecheck and tests.
