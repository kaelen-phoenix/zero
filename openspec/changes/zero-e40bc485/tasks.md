# Tasks

## 1. Etapa 1: Egress en SQL y agrupación de rechazos

- [ ] 1.1 Add `count` column with migration; merge identical job-less refusals per UTC day in insertEgress.
- [ ] 1.2 Add SQL aggregate methods to the store; rewrite summarizeEgress and the runner's suspicious check to use them.
- [ ] 1.3 Tests: burst of refusals, totals equal to before, old-DB migration.

## 2. Etapa 2: Registro de ejecuciones, cierre confirmado y vigilante de huérfanos

- [ ] 2.1 Register live box runs in state.db from runInBox.
- [ ] 2.2 Kill + confirmed disappearance with short deadline; record unkillable containers.
- [ ] 2.3 src/box/watch.ts orphan removal wired into the daemon pass.
- [ ] 2.4 Tests with simulated runtime: orphan, live, kill that does not finish.

## 3. Etapa 3: Salud de la caja, puerta autorreparable y carga

- [ ] 3.1 src/box/health.ts, config keys box.autoRestartRuntime and box.maxLoadPerCore, restart logic.
- [ ] 3.2 Gate check and safe recreation in network.ts with fresh-name fallback.
- [ ] 3.3 Tests: gate without IP, name conflict, saturation, restart gating.

## 4. Etapa 4: Fallas de infraestructura sin intentos

- [ ] 4.1 Typed InfraError from executor/gate/setup resource failures.
- [ ] 4.2 Runner requeues with wait without attempt or failure stats.
- [ ] 4.3 Tests: gate error requeue, real setup failure still fails.

## 5. Etapa 5: Daemon, status, panel, zero box doctor y documentación

- [ ] 5.1 Hold in the daemon start loop (host and container) for unhealthy box and high load.
- [ ] 5.2 Show the trouble in factoryStatus/formatStatus and panel.
- [ ] 5.3 zero box doctor command.
- [ ] 5.4 OpenSpec change, docs/agents, README.md and README.es.md.
