# Spec Delta

## ADDED Requirements

### Requirement: Resúmenes de egress en SQL
The egress summaries (connections, blocked, suspicious, per-site totals, first-seen, and the runner's suspicious check per job) MUST be computed with COUNT/SUM/GROUP BY queries in the store, and MUST NOT load every row of the egress table into memory.

#### Scenario: Totales por SQL
- **WHEN** the egress table holds 50,000 rows across 3 hosts and summarizeEgress runs
- **THEN** it returns the same totals and per-site figures as before, and Store.listEgress is not called by summarizeEgress or by the runner's suspicious check

#### Scenario: Sospechosos de un trabajo
- **WHEN** a job has suspicious refusals before and after its approved egressSeq
- **THEN** only those with seq greater than egressSeq are reported, obtained with a filtered query

### Requirement: Agrupar rechazos repetidos
insertEgress SHALL merge identical refusals (same host, port and rule, allowed=0, no job) of the same UTC day into one row whose count increases, so a burst does not grow the table; refusals with a job, allowed connections and different hosts or rules MUST stay separate rows, and summaries MUST add the counts.

#### Scenario: Ráfaga
- **WHEN** 1,000 identical refusals of host x.test, rule blocked, no job are inserted in one day
- **THEN** the table has one row with count 1000 and the summary shows blocked=1000

#### Scenario: Con trabajo
- **WHEN** two identical refusals carry job ids
- **THEN** two rows exist

#### Scenario: Base existente
- **WHEN** the database predates the count column
- **THEN** opening it adds the column with default 1 and old rows count as 1

### Requirement: Cierre confirmado del contenedor
When a box run is cut by timeout or cancellation, zero SHALL kill the container, wait until the runtime reports it gone, and if it is still present after a short deadline SHALL record it as unkillable (kv/log) and mark the box unhealthy.

#### Scenario: Kill que termina
- **WHEN** the simulated runtime stops listing the container after kill
- **THEN** the run resolves with timedOut true and no unkillable record

#### Scenario: Kill que no termina
- **WHEN** the simulated runtime answers 'could not kill container' and keeps listing it
- **THEN** the container is recorded as unkillable and the box health becomes unhealthy with that problem

### Requirement: Vigilante de huérfanos
On every daemon pass the watcher SHALL list the zero-* containers (except the gate), compare them with the box runs registered as live in state.db, and remove the ones without a live run, never touching a container of a live run or the gate.

#### Scenario: Huérfano
- **WHEN** the simulated runtime lists zero-abc-1 with no live run in state.db
- **THEN** rm -f zero-abc-1 is issued and the removal is logged

#### Scenario: Vivo
- **WHEN** zero-def-2 has a live registered run
- **THEN** it is not removed

#### Scenario: Rm que falla
- **WHEN** rm -f of an orphan answers 'did not receive an exit event'
- **THEN** the orphan is recorded as unkillable and the box becomes unhealthy

### Requirement: Salud de la caja
zero SHALL keep a box health record (healthy, problems, fix) that is unhealthy when an unkillable container exists, the gate has no IP on a network, or the runtime does not answer; while unhealthy the daemon MUST NOT start jobs that need the box (they stay queued, on the host too, not in local copies), and recovery MUST clear the hold on the next pass.

#### Scenario: Docker no responde
- **WHEN** the simulated `docker info` fails
- **THEN** health is unhealthy with the fix 'reiniciá el runtime: colima restart' and a queued job stays queued with attempt 0

#### Scenario: Recuperación
- **WHEN** the problem disappears and the next pass runs
- **THEN** health is healthy and the queued job starts

### Requirement: Reinicio automático opcional
The config SHALL have `box.autoRestartRuntime` (boolean, default false); only when true and no job is running SHALL the daemon restart the runtime (`colima restart` for Colima, `podman machine` restart for Podman) when the box is unhealthy for a runtime reason, at most once per cooldown; otherwise it MUST only show the fix.

#### Scenario: Deshabilitado
- **WHEN** the box is unhealthy and autoRestartRuntime is false
- **THEN** no restart command is executed

#### Scenario: Habilitado sin trabajos
- **WHEN** it is true and no job is running
- **THEN** the restart command runs once and a second pass within the cooldown does not repeat it

#### Scenario: Habilitado con trabajos
- **WHEN** it is true and a job is running
- **THEN** no restart is executed until it ends

### Requirement: Salud de la puerta
Each time the gate is opened zero SHALL check it is running, has an IP on both networks and responds; if not it MUST recreate it safely by removing the old container and waiting until it is gone, or by using a fresh name, so the 'name already in use' conflict never reaches the job.

#### Scenario: Sin IP
- **WHEN** the gate container is running but has an empty IPAddress on a network
- **THEN** it is removed, awaited and recreated, and open() returns a door

#### Scenario: Conflicto de nombre
- **WHEN** `run --name` answers 'Conflict. The container name is already in use' after an rm that left it around
- **THEN** open() retries with a new name derived from the gate name and succeeds

#### Scenario: Rm que no termina
- **WHEN** the old gate cannot be removed
- **THEN** open() fails with an infrastructure error and the box is marked unhealthy

### Requirement: Fallas de infraestructura no gastan intentos
Errors of the box, the gate, the runtime, and setup failures from lack of resources (timeouts, out of memory, no space, saturated machine) SHALL be classified as infrastructure failures; the runner MUST return the job to the queue with a wait, MUST NOT increase its attempt or consume setup tries, and MUST NOT count it as failed in metrics or job counts.

#### Scenario: Error de puerta
- **WHEN** gate.open throws during setup
- **THEN** the job returns to queued with a not-before wait, attempt unchanged, and computeMetrics shows no failed job

#### Scenario: Falla real de setup
- **WHEN** setup `npm ci` exits 1 with a normal error output
- **THEN** it is still a failure and counts as before

#### Scenario: Falta de recursos
- **WHEN** setup is cut by timeout while the host load is above the threshold
- **THEN** the job is requeued without counting

### Requirement: Carga de la máquina
When the host load average exceeds a configurable multiple of its CPU cores (`box.maxLoadPerCore`, default 3), the daemon SHALL NOT start new box runs until it drops, and zero status MUST show 'esperando: la máquina está saturada por otro proceso'.

#### Scenario: Saturada
- **WHEN** the injected load is 40 on 8 cores
- **THEN** queued jobs are not started and status contains the waiting text

#### Scenario: Normal
- **WHEN** the load is 4 on 8 cores
- **THEN** jobs start

### Requirement: Visibilidad en status y panel
zero status and the panel SHALL show the box trouble (problem and fix) while the box is unhealthy, in Spanish, as a clear blocker.

#### Scenario: Status
- **WHEN** the health record is unhealthy
- **THEN** factoryStatus lists the trouble with the fix 'colima restart' and the formatted status prints it

### Requirement: zero box doctor
`zero box doctor` SHALL run all the checks (runtime, orphans, unkillable containers, gate and its networks, load, egress table size) and print for each one its state and what to do, exiting non-zero when something needs action.

#### Scenario: Todo sano
- **WHEN** the simulated runtime is healthy
- **THEN** it prints OK for each check and exits 0

#### Scenario: Problemas
- **WHEN** the simulated runtime has an orphan and a gate without IP
- **THEN** it prints both with their fixes and exits 1

### Requirement: Documentación
README.md and README.es.md MUST document the box watcher, health, `box.autoRestartRuntime`, `box.maxLoadPerCore` and `zero box doctor` with the same structure and code blocks, and docs/agents/box-and-egress.md and an OpenSpec change MUST describe the behaviour.

#### Scenario: Docs
- **WHEN** test/docs.test.ts and `npx openspec validate --all` run
- **THEN** both pass
