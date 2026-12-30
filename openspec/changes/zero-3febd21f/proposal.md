# Proposal

## Why

El repositorio de zero va a traer Stryker, la herramienta que cambia el código a propósito para ver si los tests lo notan, con versión fija y configurada para una máquina de 4 núcleos y 16 GB. Vas a poder correrla a mano con `npm run mutation -- --mutate <rangos>`, y los README en inglés y en español van a explicar cómo activarla en la línea zero. No se activa nada: eso lo decidís vos en el archivo de la fábrica. Incluye además un arreglo que no pediste pero hace falta. Hoy zero le pasa los rangos a la herramienta entre comillas simples, y en Windows sin la caja de aislamiento esas comillas llegan como parte del nombre del archivo, así que Stryker no encontraría nada para probar.

## What Changes

- Dejar el repositorio de zero listo para la prueba de mutación (checkMutation)
- Supuesto: Compatibility not verified here: npm and web access were denied to this station. It is unknown whether Stryker 10.1.1 or later accepts Vitest 5.0.5 and TypeScript 7.0.2, whose main export is only `lib/version.cjs`. If no published version works, the build must say so with the error output and not force the install.
- Supuesto: Scope: the change to buildMutationCommand was not in the request. It is included because `sh` uses cmd.exe on Windows without the box, single quotes reach Stryker literally, and the requested command would then match no file. It replaces, for safe paths, the `one shell-quoted argument` wording of the unarchived change zero-c60c579c; the requirement is added under a new name.
- Supuesto: The real Stryker run is a check made once by the build, not an automated test: it is too slow for the suite. Verification checks only the configuration and the command.
- Supuesto: Time: Stryker first runs the tests related to the mutated file. For files that most tests import, such as src/config.ts, this can exceed the time limits, and the step then stays unverified without failing the attempt. The documented 30 minutes is an estimate, and on the host the run holds a `commandConcurrency` turn meanwhile.
- Supuesto: Stryker's Vitest runner is believed to run tests in worker threads, where process.chdir is not available. test/windows-exec.test.ts uses it, so mutating files that test covers (such as src/shell.ts) may leave the step unverified.
- Supuesto: Assumption: JSON was chosen over .mjs so that a test can parse the file, and `.stryker-tmp/` is ignored too. discardChanges runs `git clean -fd`, which does not remove ignored files, so a killed run may leave a sandbox in the work copy; the Vitest exclusion keeps it out of verify.
- Supuesto: Assumption: concurrency 2 leaves room for the daemon and other jobs on a machine with 4 cores and 16 GB.

## Capabilities

### New Capabilities

### Modified Capabilities
- `production-line`: Dejar el repositorio de zero listo para la prueba de mutación (checkMutation)

## Impact

Generado por zero para el trabajo 3febd21f.
