# Spec Delta

## Purpose

Cuando corran los tests del proyecto, ya no vas a ver los mensajes que imprimen los tests que pasan; solo los de los que fallan. La salida queda mucho más corta, así es más probable que los nombres de los tests fallidos queden dentro del tramo final del log que guarda la verificación. No cambia qué tests corren ni su resultado, y no se agregan dependencias.

## ADDED Requirements

### Requirement: Console output only from failing tests
The repository's test run SHALL print the console output of failing tests and MUST NOT print the console output of passing tests.

#### Scenario: The configuration asks for it
- **WHEN** the default export of vitest.config.ts is loaded
- **THEN** `test.silent` is `"passed-only"`

#### Scenario: A passing test logs and a failing test logs
- **WHEN** a child Vitest run over a temporary fixture, using the `silent` value read from vitest.config.ts and the default reporter, has one passing test and one failing test that each call console.log with a distinct marker
- **THEN** the combined stdout and stderr contains the failing test's marker and name, does not contain the passing test's marker, and the exit code is not 0

### Requirement: Failed names at the end of the output
The repository's test run SHALL end its stdout with the names of the failed tests, and of the files that failed without a failed test, listing at most 30 and the number of the rest.

#### Scenario: A test fails and a file cannot be imported
- **WHEN** a child Vitest run over a temporary fixture with zero's failed-names reporter has a passing test, a failing test and a file whose import fails
- **THEN** stdout after the summary names the failing test and the broken file, and not the passing test
