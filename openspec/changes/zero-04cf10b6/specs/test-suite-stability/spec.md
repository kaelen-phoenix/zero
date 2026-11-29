# Spec Delta

## Purpose

Cuando una prueba no puede lanzar un comando (git, por ejemplo) porque no existe, porque faltan recursos o porque el proceso se cortó, el error va a decir la causa real: el código del sistema (como ENOENT o ENOMEM), el código de salida y la señal. Hoy dice solo «undefined». Si el comando escribió algo en su salida de errores, eso se sigue mostrando. Así, cuando un trabajo falla en las pruebas por algo de la máquina, la fábrica puede ver qué pasó y no gasta intentos a ciegas. Solo cambian archivos de pruebas: el producto queda igual.

## ADDED Requirements

### Requirement: El error de run nombra la causa del arranque fallido
When spawnSync could not start the process or the process did not exit with status 0, run in test/helpers.ts MUST throw an Error whose message starts with the command and its arguments and includes the spawn error's code (or its message when there is no code), the exit status and the signal. Fields that are absent are written as none or left out. The message MUST NOT be the literal text "undefined" in place of a missing stderr.

#### Scenario: Comando inexistente
- **WHEN** run("zero-no-such-command-xyz", [], tempDir()) is called
- **THEN** it throws an Error whose message contains "zero-no-such-command-xyz" and "ENOENT" and does not contain "undefined"

#### Scenario: Corte por señal
- **WHEN** the exported failure-message builder gets the command "git", the args ["init"] and a result with status null, signal "SIGKILL", no error and stderr undefined
- **THEN** the message contains "git init" and "SIGKILL" and does not contain "undefined"

### Requirement: El stderr se sigue mostrando
When the process ran and exited with a non-zero status, run MUST keep its stderr text in the error message, together with the exit status.

#### Scenario: Git falla con salida de errores
- **WHEN** run("git", ["rev-parse", "--verify", "no-such-ref"], repo) is called on a repository made by gitRepo()
- **THEN** it throws an Error whose message contains "git rev-parse --verify no-such-ref", the exit status (for example "128") and the stderr text from git (for example "fatal")

### Requirement: El éxito no cambia
run MUST keep returning the trimmed stdout when the process exits with status 0.

#### Scenario: Comando que funciona
- **WHEN** run("git", ["rev-parse", "--abbrev-ref", "HEAD"], repo) is called on a repository made by gitRepo()
- **THEN** it returns "main"
