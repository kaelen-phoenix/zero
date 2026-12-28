# Spec Delta

## ADDED Requirements

### Requirement: Active remote session holds the machine
With keepAwake `working`, the daemon MUST hold the machine awake while the remote session is enabled in config and its saved state status is `running` (own or adopted), even with no job and no package station running.

#### Scenario: running session, no jobs
- **WHEN** runDaemon syncs with keepAwake working, remoteSession.enabled true, kv remote-session:state status running and no jobs
- **THEN** the helper is spawned once and kv keepAwake has held true

#### Scenario: adopted session
- **WHEN** the state is running with adopted true
- **THEN** the helper is spawned

### Requirement: Inactive remote sessions do not hold
The daemon SHALL NOT count the remote session as work when remoteSession is disabled or absent, or when its state is `stopped`, `stuck`, `down`, `unsupported`, `elsewhere` or missing.

#### Scenario: non-running states
- **WHEN** the sync runs with keepAwake working, no jobs, and state status stopped, stuck, down or elsewhere
- **THEN** no helper is spawned and held is false

#### Scenario: session off in config
- **WHEN** remoteSession.enabled is false but a stale running state exists
- **THEN** no helper is spawned

### Requirement: Mode off and always unchanged
keepAwake `off` MUST never hold because of the remote session, and `always` keeps holding as before.

#### Scenario: off with running session
- **WHEN** keepAwake is off and the session is running
- **THEN** no helper is spawned

### Requirement: Status says why it holds
`keepAwakeLines` (used by `zero status` and the panel) SHALL include `sesión remota` as a reason when the hold is on because of the remote session: `mantiene la máquina despierta (sesión remota)` with no jobs, and `(N trabajo(s) corriendo, sesión remota)` when jobs also run.

#### Scenario: status and panel text
- **WHEN** the daemon holds for a running session and formatStatus and overviewPage render
- **THEN** both contain `mantiene la máquina despierta (sesión remota)`

#### Scenario: jobs plus session
- **WHEN** 1 job runs and the session is running
- **THEN** the line is `mantiene la máquina despierta (1 trabajo corriendo, sesión remota)`

### Requirement: Lid warning stops asking to stay awake
When keepAwake is not `off`, the remote session's warning (`lidWarning`, remoteView, setup message) MUST NOT ask the person to keep the machine awake by hand and SHALL warn only about the lid on macOS and Windows; with keepAwake `off` the current text stays.

#### Scenario: keepAwake working on darwin
- **WHEN** lidWarning is called for darwin with keeping awake true
- **THEN** it mentions the lid and does not contain `despierta`

#### Scenario: keepAwake off
- **WHEN** lidWarning is called for darwin with keeping awake false
- **THEN** it keeps the existing text asking to leave the machine awake

#### Scenario: linux
- **WHEN** platform is linux
- **THEN** undefined as before

### Requirement: Docs match
README.md and README.es.md (same structure) and docs/agents/daemon.md MUST describe that an active remote session keeps the machine awake under `working`, and an OpenSpec change MUST record it.

#### Scenario: docs tests and openspec
- **WHEN** npm test and npx openspec validate --all run
- **THEN** test/docs.test.ts and test/wording.test.ts pass and the change validates
