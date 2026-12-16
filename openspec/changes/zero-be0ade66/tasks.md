# Tasks

## 1. Etapa 1: Etapa 1: config y módulo keep-awake

- [ ] 1.1 Add openspec change (capability keep-awake) and validate it.
- [ ] 1.2 Add keepAwake and keepAwakeLid to src/config.ts with tests.
- [ ] 1.3 Create src/keep-awake.ts with the pure command chooser and the KeepAwake controller (injectable deps, ENOENT/container no-op, respawn backoff, release).
- [ ] 1.4 Write test/keep-awake.test.ts covering commands per platform, working/always/off, helper killed, no-op without tool.

## 2. Etapa 2: Etapa 2: daemon y estado visible

- [ ] 2.1 Wire the controller into src/daemon.ts (work = running jobs or station passes in flight, release on shutdown, once-run gating, injectable hook, persisted kv state).
- [ ] 2.2 Add keepAwake to FactoryStatus in src/app.ts and the Spanish lines and warnings in src/format.ts and src/panel/html.ts.
- [ ] 2.3 Tests: new daemon takes the hold after a restart, shutdown releases, status and panel text.

## 3. Etapa 3: Etapa 3: setup, panel y documentación

- [ ] 3.1 Add setKeepAwake in src/app.ts and the panel form and POST route.
- [ ] 3.2 Ask the mode in src/setup.ts with tests.
- [ ] 3.3 Document in README.es.md, README.md, docs/agents/daemon.md and docs/agents/panel.md; run typecheck, tests and openspec validate.
