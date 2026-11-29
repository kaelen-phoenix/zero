# Proposal

## Why

Cuando una prueba no puede lanzar un comando (git, por ejemplo) porque no existe, porque faltan recursos o porque el proceso se cortó, el error va a decir la causa real: el código del sistema (como ENOENT o ENOMEM), el código de salida y la señal. Hoy dice solo «undefined». Si el comando escribió algo en su salida de errores, eso se sigue mostrando. Así, cuando un trabajo falla en las pruebas por algo de la máquina, la fábrica puede ver qué pasó y no gasta intentos a ciegas. Solo cambian archivos de pruebas: el producto queda igual.

## What Changes

- Tests: el ayudante run dice por qué no pudo arrancar un comando
- Supuesto: Assumption: spawnSync of a command that does not exist gives r.error with code ENOENT on Windows too, without shell: true. Node reports ENOENT on win32 for a direct spawn, so this holds.
- Supuesto: Assumption: this change only makes later failures (ENOMEM, EMFILE, signals) readable. It does not fix the cause of the 39d7be87 or d9f534bb failures.
- Supuesto: box.test.ts:278 only checks that gitIn throws, not the message, so changing the text breaks no existing assertion.
- Supuesto: Assumption: the capability test-suite-stability already exists only as an unarchived change (zero-579ed7a6). Requirement names must differ from those so archiving still works.

## Capabilities

### New Capabilities
- `test-suite-stability`: Tests: el ayudante run dice por qué no pudo arrancar un comando

### Modified Capabilities

## Impact

Generado por zero para el trabajo 04cf10b6.
