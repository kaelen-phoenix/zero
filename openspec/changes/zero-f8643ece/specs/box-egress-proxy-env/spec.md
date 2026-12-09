# Spec Delta

## Purpose

Dentro de la caja, Node imprime un aviso (UNDICI-EHPA) en cada proceso. Ese aviso rompía más de 30 tests y tapaba el error real en los fallos de setup y verify. Este cambio hace tres cosas: los tests ya no dependen del entorno de la caja, la caja silencia solo ese aviso (sin apagar los otros avisos de Node ni pisar un NODE_OPTIONS existente) y los mensajes de error de setup y verify descartan las líneas de avisos de Node antes de recortar el texto.

## ADDED Requirements

### Requirement: Box silences only UNDICI-EHPA
proxyEnv MUST add NODE_OPTIONS containing --disable-warning=UNDICI-EHPA alongside NODE_USE_ENV_PROXY=1, and MUST NOT set NODE_NO_WARNINGS or --no-warnings.

#### Scenario: no existing NODE_OPTIONS
- **WHEN** proxyEnv(proxy) is called with no NODE_OPTIONS in the caller's environment
- **THEN** the args include `-e NODE_OPTIONS=--disable-warning=UNDICI-EHPA` and no NODE_NO_WARNINGS

### Requirement: Existing NODE_OPTIONS respected
When the host environment already defines NODE_OPTIONS, proxyEnv SHALL append --disable-warning=UNDICI-EHPA to that value instead of replacing it, without duplicating the flag if present.

#### Scenario: existing value
- **WHEN** proxyEnv is called with NODE_OPTIONS=--max-old-space-size=512 (passed as an optional parameter defaulting to process.env.NODE_OPTIONS)
- **THEN** the NODE_OPTIONS arg is `--max-old-space-size=512 --disable-warning=UNDICI-EHPA`

#### Scenario: already present
- **WHEN** the existing value already contains --disable-warning=UNDICI-EHPA
- **THEN** the flag appears exactly once

### Requirement: Tests independent of box environment
The test run SHALL set NODE_OPTIONS with --disable-warning=UNDICI-EHPA (preserving an existing value) for every child Node process the tests launch, so `npm test` passes with NODE_USE_ENV_PROXY=1 set.

#### Scenario: fake engine under proxy env
- **WHEN** a test spawns `node` with NODE_USE_ENV_PROXY=1 in the parent environment under the vitest config
- **THEN** its stderr does not contain UNDICI-EHPA

### Requirement: Setup and verify errors drop Node warnings
Setup and verify failure messages MUST remove Node warning lines (`(node:N) [CODE] Warning: ...` and the `(Use `node --trace-warnings ...`)` line) from the command output before truncating to the last 2000 (setup) or MAX_FEEDBACK (verify) characters, keeping all other lines.

#### Scenario: npm ci error with warning
- **WHEN** output is the UNDICI-EHPA warning lines followed by `npm error code EUSAGE`
- **THEN** the message contains `npm error code EUSAGE` and no `UNDICI-EHPA`

#### Scenario: warning-only noise before long output
- **WHEN** output has a warning followed by more than the limit of real error text
- **THEN** the cut text contains only real error lines, taken from the end

#### Scenario: output without warnings
- **WHEN** output has no warning lines
- **THEN** the output is unchanged apart from the usual truncation
