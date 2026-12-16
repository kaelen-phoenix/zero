# Spec Delta

## ADDED Requirements

### Requirement: Config keepAwake
The factory file SHALL accept `keepAwake` with values `working`, `always` or `off` (default `working`) and `keepAwakeLid` boolean (default false); any other value MUST be rejected with a Spanish validation message.

#### Scenario: defaults
- **WHEN** a factory file without either key is loaded
- **THEN** config.keepAwake is 'working' and config.keepAwakeLid is false

#### Scenario: invalid
- **WHEN** the file has keepAwake: sometimes
- **THEN** loading fails with a validation error naming keepAwake

### Requirement: Command per platform
A pure function SHALL choose the helper command per platform and zero's pid: macOS `caffeinate -i -w <pid>` (plus `-s` when on AC power), Windows `powershell` with Add-Type calling SetThreadExecutionState(ES_CONTINUOUS|ES_SYSTEM_REQUIRED) that waits for the pid, Linux `systemd-inhibit --what=idle:sleep --who=zero --why=... --mode=block` over a process that waits for the pid, adding handle-lid-switch to --what only when keepAwakeLid is true; none MUST use sudo, powercfg or admin rights.

#### Scenario: darwin
- **WHEN** platform darwin, pid 42, no AC info
- **THEN** command is caffeinate with args -i -w 42

#### Scenario: linux lid
- **WHEN** platform linux, keepAwakeLid true
- **THEN** --what is idle:sleep:handle-lid-switch

### Requirement: Working mode follows the work
With keepAwake `working` the daemon SHALL start the helper when at least one job is running or a package station is running, and MUST stop it when none is; with `always` it SHALL hold from daemon start to shutdown; with `off` it MUST never start it.

#### Scenario: start and stop
- **WHEN** a job is running then finishes, with injected spawner
- **THEN** the helper is spawned once while it runs and killed after it ends

#### Scenario: off
- **WHEN** mode off with a job running
- **THEN** nothing is spawned

### Requirement: Tied to zero's life
The helper MUST be tied to the zero process so that when zero dies the machine is no longer held: each platform command waits on zero's pid, and the daemon SHALL kill the helper on shutdown.

#### Scenario: pid tie
- **WHEN** the command is built for each platform
- **THEN** it references the daemon pid as the thing waited for

### Requirement: Survives restart
A new daemon process after a restart or self-update SHALL take the hold again on its first loop if the mode and the work call for it, without leaving a duplicate helper of the previous pid.

#### Scenario: restart
- **WHEN** a first daemon holds, stops, and a second daemon starts with a running job in state.db
- **THEN** the second spawns its own helper with its own pid

### Requirement: No-op without the tool
When the tool is missing (spawn error ENOENT, systemd-inhibit absent, running in a container, unknown platform) zero SHALL do nothing, MUST NOT throw or fail a job, and SHALL record a reason so `zero status` says it once.

#### Scenario: missing tool
- **WHEN** the spawner fails with ENOENT
- **THEN** the daemon keeps running, no retry spam, status holds an 'unavailable' reason

#### Scenario: helper dies
- **WHEN** the helper exits unexpectedly while work continues
- **THEN** the next loop respawns it at most with a backoff and logs a warning, never throws
