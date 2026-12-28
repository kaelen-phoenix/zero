# Proposal

## Why

Ahora vas a poder activar, en cada línea, una prueba de mutación que corre sólo sobre las líneas que cambió el intento. Se configura con `checkMutation` en `zero.factory.yaml`, con el comando que vos elijas, por ejemplo StrykerJS. Después de la verificación, zero calcula qué líneas de código cambiaron (sin contar tests ni la especificación), corre tu comando dentro de la caja con su propio límite de tiempo y lee el informe JSON. Los mutantes que sobrevivieron (archivo, línea, tipo de mutación) le llegan a la revisión como dato. Así la revisión puede pedir tests mejores con evidencia concreta. Por ahora es sólo informativo: nunca hace fallar un intento, y si la herramienta no está instalada, se pasa del tiempo o el informe no se puede leer, zero lo anota y sigue. Zero no instala Stryker ni ninguna otra herramienta: eso queda a tu decisión en cada repositorio.

## What Changes

- Diff-scoped mutation testing as data for review (checkMutation)
- Supuesto: Interpretation: the research note suggests `verify.mutation`, but `verify` is already an array of command strings in src/config.ts:356. The setting is a new line key `checkMutation`, next to `checkDependencies` and `checkCode`.
- Supuesto: Assumption: the report follows the mutation-testing-elements JSON schema (`files.<path>.mutants[].{mutatorName, replacement, status, location.start.line}`), which Stryker's json reporter writes to reports/mutation/mutation.json. Other tools (mutmut, PIT, cargo-mutants) need a reporter or converter to this schema. Only this schema is parsed for now.
- Supuesto: StrykerJS reportedly scores the whole file with line ranges (n8n PR). zero filters survivors to the computed ranges itself, so the count stays scoped to the diff whatever the tool does.
- Supuesto: vitest-runner versions below 10.1 reportedly let every mutant survive inside `describe` blocks. That would flood review with false survivors. Pinning the version is the person in charge's choice per repository and should be stated in the docs. zero does not check it.
- Supuesto: Default globs are JS/TS extensions, because Stryker is the documented case. Other ecosystems must set `globs`.
- Supuesto: The `{mutate}` value is one shell-quoted argument. Stryker accepts a comma-separated `--mutate` list. Paths containing commas would be ambiguous. That is accepted as an edge case.
- Supuesto: Mutation runs can be slow. The step has its own timeout (default 10 minutes) and runs once per attempt, after verify. It adds wall time on every attempt of lines that turn it on.
- Supuesto: The report is read from the work copy on the host after the box command. This assumes the box mounts the copy read-write, as the checkCode and verify steps already do.
- Supuesto: Stages are not used: the change is one module, one runner insertion, config, tests and docs, about the size of the checkCode change.

## Capabilities

### New Capabilities

### Modified Capabilities
- `production-line`: Diff-scoped mutation testing as data for review (checkMutation)

## Impact

Generado por zero para el trabajo c60c579c.
