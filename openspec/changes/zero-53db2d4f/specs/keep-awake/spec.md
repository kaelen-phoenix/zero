# Spec Delta

## Purpose

zero va a evitar que la máquina se duerma por inactividad mientras trabaja, en macOS, Windows y Linux, sin permisos de administrador. Hay una opción nueva en el archivo de la fábrica, `keepAwake`: `working` (por defecto: solo mientras hay trabajos corriendo o una estación de paquete en marcha), `always` (mientras la fábrica esté encendida) y `off` (como hoy). Se pregunta en `zero setup` y se cambia desde el panel. La pantalla se puede apagar y bloquear igual. En Linux hay una opción aparte, `keepAwakeLid` (apagada por defecto), para que cerrar la tapa tampoco suspenda, con aviso de calor en laptops. Si falta la herramienta (Linux sin systemd, un contenedor Docker, un servidor), zero no hace nada ni da error, y lo dice una vez en `zero status`. `zero status` y el panel muestran "mantiene la máquina despierta (N trabajos corriendo)" o "la máquina puede dormirse", y avisan que cerrar la tapa en macOS y Windows duerme la máquina igual y que, en una fábrica distribuida, otra máquina retoma sus trabajos. Se documenta en README.es.md, README.md y en docs/agents.

## ADDED Requirements

### Requirement: Setting
The factory file SHALL accept `keepAwake` with values `working`, `always` and `off` (default `working`) and `keepAwakeLid` as a boolean (default false); any other value MUST be rejected by the schema.

#### Scenario: defaults
- **WHEN** a factory file without these keys is loaded
- **THEN** config.keepAwake is `working` and config.keepAwakeLid is false

#### Scenario: invalid
- **WHEN** the file says `keepAwake: sometimes`
- **THEN** loading fails naming the key

### Requirement: Command per platform
zero MUST choose the helper command by platform without administrator rights and tie it to the zero process pid: `caffeinate -i -w <pid>` on darwin; PowerShell with Add-Type calling SetThreadExecutionState(ES_CONTINUOUS | ES_SYSTEM_REQUIRED) and waiting for the pid on win32 (no powercfg); `systemd-inhibit --what=idle:sleep --who=zero --why=<text> --mode=block` over a process that ends when the pid ends on linux, adding `handle-lid-switch` to `--what` only when keepAwakeLid is true.

#### Scenario: darwin
- **WHEN** keepAwakeCommand is asked for platform darwin and pid 123
- **THEN** it returns caffeinate with args -i -w 123

#### Scenario: win32
- **WHEN** asked for platform win32 and pid 123
- **THEN** it returns powershell with a script containing SetThreadExecutionState and the pid, and no powercfg

#### Scenario: linux
- **WHEN** asked for platform linux, pid 123, keepAwakeLid false
- **THEN** it returns systemd-inhibit with --what=idle:sleep, --who=zero and --mode=block, and no handle-lid-switch

#### Scenario: linux lid
- **WHEN** keepAwakeLid is true
- **THEN** --what is idle:sleep:handle-lid-switch

### Requirement: Working mode follows the work
With keepAwake `working` the daemon SHALL start the helper when at least one job is running or a package station pass is in progress and stop it when none is, with `always` it SHALL hold it from daemon start to daemon end, and with `off` it MUST NOT start any helper; a reloaded factory file changing the mode or keepAwakeLid MUST take effect without restarting the daemon.

#### Scenario: working start and stop
- **WHEN** the controller is told 0 jobs, then 1, then 0 (fake spawner)
- **THEN** the helper is spawned once on the 1 and killed on the second 0, with no spawn at the first 0

#### Scenario: no respawn
- **WHEN** the count goes from 1 to 2
- **THEN** no second helper is spawned

#### Scenario: always
- **WHEN** mode is always and 0 jobs
- **THEN** one helper is running

#### Scenario: off
- **WHEN** mode is off and 3 jobs
- **THEN** nothing is spawned and the state is off

#### Scenario: mode change
- **WHEN** the mode changes from always to off while the helper runs
- **THEN** the helper is killed

### Requirement: Helper dies with zero
The helper MUST be bound to the daemon's lifetime: it waits on the daemon's pid, and the daemon SHALL kill it when the loop ends (shutdown, error or once run) and when the helper's own process is no longer wanted.

#### Scenario: loop ends
- **WHEN** the daemon loop finishes while a helper is held
- **THEN** the fake helper has been killed

#### Scenario: helper exits alone
- **WHEN** the helper exits by itself while work continues
- **THEN** the state reports it is not holding and the controller may start it again on the next tick without a crash

### Requirement: No tool is a no-op
When the tool is missing, in a container (inContainer), or the platform is unsupported, zero MUST do nothing and raise no error, and the state SHALL record the reason once so `zero status` shows it a single time.

#### Scenario: spawn ENOENT
- **WHEN** the spawner reports the tool is not found
- **THEN** no exception escapes, the state is `unavailable` with a reason, and no retry spawn happens on each tick

#### Scenario: container
- **WHEN** inContainer is true
- **THEN** nothing is spawned and the state says the host is responsible

### Requirement: Status visibility
`zero status` (formatStatus) and the panel overview SHALL show "mantiene la máquina despierta (N trabajos corriendo)" while holding and "la máquina puede dormirse" otherwise, the reason when the tool is unavailable, and a warning that closing a laptop lid still sleeps macOS and Windows and that in a distributed factory another machine takes over its jobs; with `off` the status MUST NOT claim to hold.

#### Scenario: holding
- **WHEN** FactoryStatus.keepAwake is holding with 2 jobs
- **THEN** the text contains "mantiene la máquina despierta (2 trabajos corriendo)"

#### Scenario: idle
- **WHEN** the state is not holding
- **THEN** the text contains "la máquina puede dormirse"

#### Scenario: unavailable
- **WHEN** the state is unavailable with a reason
- **THEN** the reason appears in status

#### Scenario: panel
- **WHEN** overviewPage renders a holding status
- **THEN** the HTML contains the same sentence

### Requirement: Changing it
The person in charge SHALL be able to change keepAwake from `zero setup` (a question that is skipped inside a container) and from the panel overview via a POST that validates the value and writes the factory file; no chat tool MAY change it.

#### Scenario: setup
- **WHEN** runSetup runs with a fake choosing `always`
- **THEN** the factory file has keepAwake: always

#### Scenario: panel
- **WHEN** POST /keep-awake with mode=off
- **THEN** the file has keepAwake: off and the page flashes confirmation; an invalid mode changes nothing

#### Scenario: container setup
- **WHEN** setup runs in a container
- **THEN** the question is not asked
