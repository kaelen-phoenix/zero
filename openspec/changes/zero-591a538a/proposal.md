# Proposal

## Why

`npm test` va a lanzar menos procesos en paralelo para que la máquina no se quede sin memoria. Ya no abre más procesos que núcleos tiene la máquina, cuenta 1 GB de memoria libre por proceso en lugar de 512 MB y sigue limitado por la memoria total. Nunca baja de 2. Además, si definís la variable de entorno ZERO_TEST_WORKERS con un número entero positivo (por ejemplo `ZERO_TEST_WORKERS=2`), la suite usa exactamente esa cantidad. Sirve para cuando la fábrica corre verify mientras otros trabajos están activos. El producto no cambia: solo cambian la configuración de pruebas, sus pruebas y la documentación.

## What Changes

- Workers de prueba más conservadores y variable ZERO_TEST_WORKERS
- Supuesto: Assumption: the total-memory bound (1.5 GiB per worker) and the floor of 2 from the previous change stay as they are. The request only asks to remove oversubscription, use 1 GiB per worker of free memory and add the variable.
- Supuesto: Assumption: ZERO_TEST_WORKERS is used as given, with no CPU or memory cap, and may be 1. 'Fix the count' was read literally. Invalid values are ignored rather than failing the run.
- Supuesto: Free memory is still measured once at startup, so a machine whose memory is taken by other processes during the run can still run out. Fewer workers make the suite slower. Each test keeps its 120 s timeout.
- Supuesto: The line does not set ZERO_TEST_WORKERS by itself yet. It only takes effect if the environment of verify or of the person in charge defines it.
- Supuesto: Confirming that a whole run on Windows finishes without memory errors depends on how much memory is free at that moment. Verification can only check that npm test passes.

## Capabilities

### New Capabilities
- `test-suite-stability`: Workers de prueba más conservadores y variable ZERO_TEST_WORKERS

### Modified Capabilities

## Impact

Generado por zero para el trabajo 591a538a.
