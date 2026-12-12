# Spec Delta

## Purpose

Si lo prendés, zero mantiene encendida una sesión remota de un cliente de chat con agente (primero Claude Code con Remote Control) en tu máquina, para que puedas hablarle desde el celular u otra computadora. Está apagado por defecto y se configura con `remoteSession` en el archivo de la fábrica o en `zero setup`. Zero la enciende al arrancar la fábrica, con tu login normal del cliente (no guarda tokens) y sin modos que aprueban todo. Cada `checkMinutes` verifica que el proceso siga vivo y, si el cliente lo permite, que la sesión siga conectada. Si se cae, la reinicia con espera creciente y un tope de intentos; si no puede, lo muestra como traba con el motivo y qué hacer. Si ya abriste una sesión a mano, la detecta y la vigila sin matarla ni duplicarla. `zero status`, el briefing, el panel y una herramienta del chat muestran si está activa, desde cuándo, la última verificación, la máquina y cómo conectarte. Hay comandos `zero remoto on|off|status`. Con varias máquinas corre en una sola (`machine`), y con respaldo usa la concesión de las estaciones, así que nunca hay dos iguales. También avisa de los riesgos (tapa cerrada, acceso a la máquina desde afuera). Codex y OpenCode quedan declarados como "sin equivalente verificado", y zero lo dice claramente.

## ADDED Requirements

### Requirement: Config off by default
The factory file MUST accept an optional strict `remoteSession` block ({client, cwd, name, checkMinutes (integer >= 1, default 5), machine, permissionMode, failover (list of machines)}) and the feature SHALL be off when the block is absent or `enabled` is false.

#### Scenario: absent block
- **WHEN** a factory file without remoteSession is parsed and the daemon runs a pass
- **THEN** config.remoteSession is undefined and no client process is started

#### Scenario: invalid values
- **WHEN** remoteSession has checkMinutes 0 or an unknown key
- **THEN** parseFactory fails with a Spanish message

### Requirement: Agnostic core
The core supervisor MUST depend only on a generic `RemoteClient` interface (start, isAlive, connection check optional, detect existing, stop, describe how to connect); everything specific to Claude Code SHALL live in `src/engines/` with its documentation in `integrations/claude-code/`, and `src/` MUST NOT import from `integrations/`.

#### Scenario: core test
- **WHEN** test/core-agnostic.test.ts runs
- **THEN** it passes with the new files

#### Scenario: unsupported client
- **WHEN** client is codex or opencode
- **THEN** zero reports in Spanish that no remote-session adapter is available for that client and starts nothing

### Requirement: Start at factory start
When enabled and this machine is the designated one, the daemon SHALL start the session on its first pass (including after a machine restart or a self-update restart) using the client's existing login, and MUST NOT write any token to the store, files or logs.

#### Scenario: first pass starts
- **WHEN** the daemon runs with a simulated client and the feature enabled
- **THEN** the client's start is called once with the configured cwd and name and the state records status running with startedAt

#### Scenario: no secrets
- **WHEN** the client emits a token-like string in its output
- **THEN** it does not appear in kv state, logs or coordination records

### Requirement: Periodic verification
Every `checkMinutes` the supervisor SHALL check that the process is alive and, when the client supports it, that the session is connected; a dead process or a disconnected session MUST count as down. It MUST record `lastCheckAt`.

#### Scenario: alive and connected
- **WHEN** a check runs and the simulated client reports alive and connected
- **THEN** state stays running and lastCheckAt is updated

#### Scenario: alive but disconnected
- **WHEN** the process is alive but the connection check says not registered
- **THEN** the supervisor treats it as down and restarts it

#### Scenario: not due
- **WHEN** a pass runs before checkMinutes elapsed
- **THEN** no check is made

### Requirement: Restart with backoff and cap
When the session is down the supervisor SHALL restart it with growing waits between attempts (doubling from checkMinutes, capped) and, after a maximum number of consecutive failed attempts, MUST stop retrying and mark the state `stuck` with the reason and what to do; a successful check resets the counter.

#### Scenario: restart
- **WHEN** the process dies
- **THEN** the next due pass starts it again and increments restarts

#### Scenario: backoff
- **WHEN** two starts fail in a row
- **THEN** the wait before the third attempt is longer than before the second

#### Scenario: cap reached
- **WHEN** the maximum attempts fail
- **THEN** status is stuck, no further start is called, and the reason includes a login hint such as 'volvé a iniciar sesión en Claude Code' when the client reported an auth failure

#### Scenario: recovery by owner
- **WHEN** `zero remoto on` runs after stuck
- **THEN** the counter resets and a start is attempted

### Requirement: Existing manual session
If the client reports a session already running that zero did not start, the supervisor MUST NOT kill or duplicate it: it SHALL adopt it (status running, `adopted: true`) and watch it, or only warn when it cannot be watched.

#### Scenario: detected
- **WHEN** detect returns an existing session
- **THEN** start is not called, state is adopted and the checks go on

#### Scenario: adopted one disappears
- **WHEN** an adopted session is gone at a check
- **THEN** zero starts its own

### Requirement: Safe permission mode
The supervisor MUST NEVER start the client with a permission mode that skips approvals; the configured mode SHALL default to the client's normal one and a skipping mode MUST be refused when the file is parsed and when starting.

#### Scenario: dangerous mode in file
- **WHEN** permissionMode is a bypass/dangerously-skip value
- **THEN** parseFactory fails and nothing starts

#### Scenario: default
- **WHEN** no mode is configured
- **THEN** the start arguments contain no permission flag and none that bypasses approvals

### Requirement: CLI and chat tool
`zero remoto on|off|status` SHALL turn the session on or off (editing the factory file through editFactory, with the daemon picking it up) and show its state, and an equivalent chat (MCP) tool SHALL give the same status; the logic MUST live in src/app.ts, not duplicated.

#### Scenario: status
- **WHEN** `zero remoto status` runs
- **THEN** it prints in Spanish active or not, since when, last check, machine and how to connect

#### Scenario: off
- **WHEN** `zero remoto off` runs while zero started the session
- **THEN** the client is stopped, the config is disabled and status shows apagada

#### Scenario: off with adopted
- **WHEN** the session is adopted
- **THEN** off stops only watching and does not kill the manual session

#### Scenario: mcp tool
- **WHEN** the MCP tool is called
- **THEN** it returns the same text as the CLI status

### Requirement: Visibility
`zero status`, the briefing and the panel SHALL show whether the remote session is active, since when, the last check, the machine it runs on and how to connect (name or link), and a stuck session MUST appear as a jam with its reason and action.

#### Scenario: status line
- **WHEN** state is running
- **THEN** zero status and the briefing include a remote-session line with those fields

#### Scenario: stuck shown
- **WHEN** state is stuck
- **THEN** the briefing lists it as a jam with reason and action

#### Scenario: disabled
- **WHEN** the feature is off
- **THEN** no line appears

### Requirement: Single machine and failover
The session SHALL run only on `machine` (default: this machine's name when not distributed); with `failover` listing several machines and the distributed factory on, it MUST use the same lease mechanism as station failover (stationLeasePass) so that at most one machine runs it, and a machine that loses the lease MUST stop its session.

#### Scenario: other machine
- **WHEN** machine names another machine
- **THEN** this one starts nothing and status says where it runs

#### Scenario: lease held
- **WHEN** two machines with failover run passes against memoryCoord
- **THEN** only the holder starts the client

#### Scenario: takeover
- **WHEN** the holder's lease expires
- **THEN** the other machine takes it and starts the session; the first stops its own if it comes back without the lease

#### Scenario: coordination unreachable
- **WHEN** the coordination fails
- **THEN** a machine without the lease does not start (fails closed)

### Requirement: Awake and lid warnings
While the session is on, zero SHALL say on status and setup that with the lid closed on Mac or Windows the session drops and that sleeping the machine drops it; it MUST ask the machine to stay awake only through a keep-awake setting if one exists, and MUST NOT install anything.

#### Scenario: warning
- **WHEN** platform is darwin or win32 and the feature is on
- **THEN** status output contains the lid warning

#### Scenario: linux
- **WHEN** platform is linux
- **THEN** no lid warning is shown

### Requirement: Setup option and documentation
`zero setup` SHALL offer the option (default no, listing only clients with an adapter) and README.es.md, README.md and docs/agents MUST document the feature, the first adapter, clients without an adapter and the risk of an open session with access to the machine, with the same structure in both READMEs.

#### Scenario: setup default
- **WHEN** setup is run answering default to every question
- **THEN** remoteSession is not written

#### Scenario: setup yes
- **WHEN** the person chooses Claude Code and a folder
- **THEN** the factory file gets remoteSession with that client and cwd

#### Scenario: docs tests
- **WHEN** test/docs.test.ts and test/wording.test.ts run
- **THEN** they pass
