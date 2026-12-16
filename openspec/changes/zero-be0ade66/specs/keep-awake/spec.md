# Spec Delta

## Purpose

Si la máquina se duerme por inactividad, la fábrica se detiene. Con este cambio zero puede evitarlo sin permisos de administrador, en macOS, Windows y Linux. Hay una opción nueva en el archivo de la fábrica, `keepAwake`, con tres valores: `working` (por defecto: la máquina se mantiene despierta solo mientras hay trabajos corriendo o una estación de paquete en marcha), `always` (mientras la fábrica esté encendida) y `off` (como hoy). La pantalla puede apagarse y bloquearse igual. La opción se pregunta en `zero setup` y se cambia desde el panel. En Linux hay además `keepAwakeLid: true`, apagada por defecto, que también evita la suspensión al cerrar la tapa (avisa del calor en laptops). El auxiliar que retiene la máquina (caffeinate, PowerShell o systemd-inhibit) muere cuando muere zero, y el daemon nuevo lo vuelve a tomar tras un reinicio o una autoactualización. Si la herramienta no existe (Linux sin systemd, contenedor Docker, servidor que nunca duerme), zero no hace nada y `zero status` lo dice una vez, sin error. `zero status` y el panel muestran "mantiene la máquina despierta (N trabajos corriendo)" o "la máquina puede dormirse", y avisan que cerrar la tapa en macOS y Windows duerme la máquina igual y que en una fábrica distribuida otra máquina retoma los trabajos. Se documenta en README.es.md, README.md y docs/agents.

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

#### Scenario: darwin AC
- **WHEN** platform darwin on AC power
- **THEN** args include -s

#### Scenario: win32
- **WHEN** platform win32, pid 42
- **THEN** command is powershell whose script contains SetThreadExecutionState and waits for pid 42, and contains no powercfg

#### Scenario: linux
- **WHEN** platform linux, keepAwakeLid false
- **THEN** args contain --what=idle:sleep, --who=zero, --mode=block and not handle-lid-switch

#### Scenario: linux lid
- **WHEN** platform linux, keepAwakeLid true
- **THEN** --what is idle:sleep:handle-lid-switch

### Requirement: Working mode follows the work
With keepAwake `working` the daemon SHALL start the helper when at least one job is running or a package station is running, and MUST stop it when none is; with `always` it SHALL hold from daemon start to shutdown; with `off` it MUST never start it.

#### Scenario: start and stop
- **WHEN** a job is running then finishes, with injected spawner
- **THEN** the helper is spawned once while it runs and killed after it ends

#### Scenario: station
- **WHEN** a package station pass is in flight and no job runs
- **THEN** the helper is held

#### Scenario: always
- **WHEN** mode always and no work
- **THEN** the helper is held

#### Scenario: off
- **WHEN** mode off with a job running
- **THEN** nothing is spawned

#### Scenario: mode change
- **WHEN** the file changes from working to off while held
- **THEN** the helper is released on the next loop

### Requirement: Tied to zero's life
The helper MUST be tied to the zero process so that when zero dies the machine is no longer held: each platform command waits on zero's pid, and the daemon SHALL kill the helper on shutdown.

#### Scenario: pid tie
- **WHEN** the command is built for each platform
- **THEN** it references the daemon pid as the thing waited for

#### Scenario: shutdown
- **WHEN** the daemon stops after holding
- **THEN** the helper process was killed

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

#### Scenario: container
- **WHEN** inContainer() is true
- **THEN** no spawn is attempted and the reason says the host is responsible

#### Scenario: helper dies
- **WHEN** the helper exits unexpectedly while work continues
- **THEN** the next loop respawns it at most with a backoff and logs a warning, never throws

### Requirement: Status visibility
`zero status` and the panel SHALL show, in Spanish, 'mantiene la máquina despierta (N trabajos corriendo)' when held or 'la máquina puede dormirse' when not, the unavailable reason once when the tool is missing, and a notice that closing a laptop lid still sleeps macOS and Windows and that in a distributed factory another machine takes over the jobs; with keepAwake off it SHALL show only that the machine can sleep.

#### Scenario: held
- **WHEN** status is built with hold active and 2 jobs running
- **THEN** text includes 'mantiene la máquina despierta (2 trabajos corriendo)'

#### Scenario: idle
- **WHEN** working mode and no work
- **THEN** text includes 'la máquina puede dormirse'

#### Scenario: lid warning
- **WHEN** platform darwin or win32 and keepAwake not off
- **THEN** the lid warning appears; in a distributed factory it adds the takeover note

#### Scenario: panel
- **WHEN** the panel home is rendered
- **THEN** it contains the same line

### Requirement: Setup and panel editing
`zero setup` SHALL ask the keepAwake mode (skipped in a container) and write it to the factory file, and the panel SHALL offer a form that sets keepAwake and keepAwakeLid through the factory file, rejecting invalid values.

#### Scenario: setup
- **WHEN** the wizard runs with the answer 'always'
- **THEN** the file has keepAwake: always

#### Scenario: panel post
- **WHEN** POST to the keep-awake route with mode=off
- **THEN** the file has keepAwake: off and the panel redirects back

#### Scenario: panel invalid
- **WHEN** POST with mode=x
- **THEN** the file is unchanged and an error message is shown

### Requirement: Documentation
README.es.md and README.md SHALL document keepAwake, keepAwakeLid, per-platform behaviour, the lid warnings and that in Docker the host is responsible, with the same structure and code blocks, and the area file under docs/agents/ SHALL describe the behaviour.

#### Scenario: docs test
- **WHEN** test/docs.test.ts and test/wording.test.ts run
- **THEN** they pass with the new sections
