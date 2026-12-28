# Proposal

## Why

Hoy, cuando zero corre una estación con Codex (spec, build, review, security, reply, scout, unjam), Codex lee el archivo personal ~/.codex/config.toml de la máquina y sus reglas. Eso incluye perfiles, esfuerzo de razonamiento, hooks, proveedor y proyectos con confianza. Así, un cambio personal tuyo cambia lo que hace la fábrica sin que zero se entere. Con este cambio: - zero arranca Codex sin esa configuración personal ni sus reglas, y nunca le pide guardar confianza en un directorio. - zero le pasa el esfuerzo de razonamiento en forma explícita, para que no quede en el mínimo. - zero reenvía solo el dato de dónde está guardado tu login (por ejemplo, el llavero del sistema), así tu sesión sigue funcionando. - zero exige Codex 0.169.0 o posterior. Si la versión instalada es más vieja, Codex queda en pausa con un aviso en `zero status` y en el panel que dice qué versión encontró. Las estaciones siguen con el próximo motor de su lista de respaldo, y zero no instala ni actualiza nada por su cuenta.

## What Changes

- Codex sin la configuración personal de la máquina y con versión mínima 0.169
- Supuesto: `--ignore-user-config`, `--ignore-rules` and the 0.169 trust change come from the research note (changelog, PR #60041). They could not be checked here with `codex exec --help` or a real run. If a flag is named differently, the only proof is a real run with Codex ≥ 0.169.
- Supuesto: Reasoning effort is fixed at "medium", Codex's usual default, because zero has no effort setting today. A user who had `high` in their personal config will see a change. A configurable `codex.reasoningEffort` is left as a follow-up.
- Supuesto: Only `cli_auth_credentials_store` is forwarded. Other personal settings that someone may depend on (a custom `model_provider`, a proxy base URL, profiles) stop applying on purpose. A ChatGPT sign-in in the keyring keeps working only if that key is read correctly; otherwise Codex answers 401 and zero pauses it as signed out.
- Supuesto: config.toml is read with a narrow line scan, not a TOML parser (there is no TOML dependency), so exotic syntax (multi-line strings, inline tables at top level) yields no forwarded value.
- Supuesto: `codex --version` adds one short process per call. It is not cached, so an upgrade is picked up on the next call. A version that cannot be read counts as outdated, which pauses Codex rather than risking unknown flags.
- Supuesto: Inside the isolation box the same flags and gate apply to the box image's codex. An older codex in the image pauses Codex for box calls too.
- Supuesto: Some reports say `~/.codex/AGENTS.md` and `~/.codex/rules/*.rules` still load even with these flags. This change does not cover that (see follow-ups).

## Capabilities

### New Capabilities
- `agent-engines`: Codex sin la configuración personal de la máquina y con versión mínima 0.169

### Modified Capabilities

## Impact

Generado por zero para el trabajo 4126b5cf.
