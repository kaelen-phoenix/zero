# Spec Delta

## Purpose

Hoy, cuando zero corre una estación con Codex (spec, build, review, security, reply, scout, unjam), Codex lee el archivo personal ~/.codex/config.toml de la máquina y sus reglas. Eso incluye perfiles, esfuerzo de razonamiento, hooks, proveedor y proyectos con confianza. Así, un cambio personal tuyo cambia lo que hace la fábrica sin que zero se entere. Con este cambio: - zero arranca Codex sin esa configuración personal ni sus reglas, y nunca le pide guardar confianza en un directorio. - zero le pasa el esfuerzo de razonamiento en forma explícita, para que no quede en el mínimo. - zero reenvía solo el dato de dónde está guardado tu login (por ejemplo, el llavero del sistema), así tu sesión sigue funcionando. - zero exige Codex 0.169.0 o posterior. Si la versión instalada es más vieja, Codex queda en pausa con un aviso en `zero status` y en el panel que dice qué versión encontró. Las estaciones siguen con el próximo motor de su lista de respaldo, y zero no instala ni actualiza nada por su cuenta.

## ADDED Requirements

### Requirement: Codex runs without the user's config and rules
Every `codex exec` invocation built by `codexInvocation` MUST include `--ignore-user-config` and `--ignore-rules`, with the sandbox on and off and for every access (read, web, write), and MUST NOT include `--trust`.

#### Scenario: sandbox on, every access
- **WHEN** codexInvocation is called with access read, web and write and sandbox "on"
- **THEN** args contain `--ignore-user-config` and `--ignore-rules` and no `--trust`, and the last arg is still `-`

#### Scenario: sandbox off
- **WHEN** codexInvocation is called with sandbox "off"
- **THEN** args contain `--ignore-user-config` and `--ignore-rules` and no `--trust`, next to `danger-full-access` and `-c approval_policy="never"`

### Requirement: Reasoning effort is explicit
Every `codex exec` invocation MUST pass the reasoning effort explicitly as the pair `-c` `model_reasoning_effort="medium"`, whether or not a model is requested.

#### Scenario: with and without model
- **WHEN** codexInvocation is called with `model: "m"` and without a model
- **THEN** in both cases args contain `-c` immediately followed by `model_reasoning_effort="medium"`

### Requirement: The sign-in store is forwarded
When the top-level `cli_auth_credentials_store` of `<CODEX_HOME>/config.toml` is `file`, `keyring` or `auto`, `codex exec` MUST receive it as `-c` `cli_auth_credentials_store="<value>"`. CODEX_HOME is the request's env, then the process env, else `~/.codex`. No other setting of that file SHALL be forwarded. When the file is missing or unreadable, the key is absent, inside a table, or has any other value, no such flag SHALL be added.

#### Scenario: keyring forwarded
- **WHEN** a fake codex runs through codexEngine.run with req.env CODEX_HOME pointing to a temp folder whose config.toml has `cli_auth_credentials_store = "keyring"` at top level plus `model_reasoning_effort = "low"` and a `[profiles.x]` table
- **THEN** the recorded args contain `-c` followed by `cli_auth_credentials_store="keyring"`, contain `model_reasoning_effort="medium"` and contain nothing from the profile table

#### Scenario: no file
- **WHEN** CODEX_HOME points to an empty temp folder
- **THEN** the recorded args contain no `cli_auth_credentials_store` and the call proceeds normally

#### Scenario: key inside a table or invalid value
- **WHEN** config.toml has `cli_auth_credentials_store = "keyring"` only under a `[section]` header, or a top-level value `"vault"`
- **THEN** no `cli_auth_credentials_store` flag is added

### Requirement: Codex below 0.169.0 is refused before it runs
Before each `codex exec`, the Codex engine (sandboxed and unsandboxed) MUST run `codex --version` with a 10-second limit. When the output has no `X.Y.Z` version, the exit is non-zero, or the version is lower than 0.169.0, the engine MUST return `ok: false` with `outdated` set to the version found (or `desconocida`) and MUST NOT start `codex exec`. Versions 0.169.0 and higher (pre-release suffixes ignored) SHALL proceed. When `codex --version` cannot start, the error SHALL be the same one a missing codex gives today.

#### Scenario: old version
- **WHEN** a fake codex answers `--version` with `codex-cli 0.168.2`
- **THEN** codexEngine.run returns ok false with outdated "0.168.2" and the fake never receives an `exec` call

#### Scenario: minimum and newer
- **WHEN** the fake answers `codex-cli 0.169.0`, then `codex-cli 0.170.1-alpha.2`
- **THEN** exec runs and its answer is returned with no outdated mark

#### Scenario: unreadable version
- **WHEN** the fake answers `--version` with exit code 1 or with text without a version
- **THEN** the result is ok false with outdated "desconocida" and no exec call

#### Scenario: unsandboxed engine
- **WHEN** unsandboxedCodexEngine.run is called against a fake reporting 0.160.0
- **THEN** the result is ok false with outdated "0.160.0"

### Requirement: An outdated engine is paused and replaced
An agent call whose result has `outdated` MUST be recorded on its agent span as `zero.engine.outdated` (the version). The budget MUST pause that engine until UNKNOWN_RESET_MS after that call, unless a later call on this machine has no mark. The pause reason SHALL name the engine, the version found and 0.169.0. The runner MUST treat the call like a signed-out one, so the station continues with the next engine of its chain in the same attempt.

#### Scenario: budget pause and reason
- **WHEN** the store has a recent agent span for engine codex with `zero.engine.outdated: "0.168.0"`
- **THEN** the budget state shows codex paused with an `until` and a reason containing `codex`, `0.168.0` and `0.169.0`, and pickEngine for a station whose chain is codex then claude picks claude with that reason

#### Scenario: later good call ends the pause
- **WHEN** a later codex agent span without the mark follows the marked one
- **THEN** codex is not paused

#### Scenario: runner falls back
- **WHEN** a fake agent for codex returns outdated on build and the chain has a fallback engine
- **THEN** the same attempt continues with the fallback engine, as it does for signedOut
