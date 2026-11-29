# Proposal

## Why

La suite de pruebas va a calcular cuántos procesos en paralelo lanza según tres cosas: los núcleos de la máquina, la memoria libre y la memoria total. Toma el valor más bajo de los tres y nunca baja de 2. Así, en una máquina con poca memoria, `npm test` usa menos procesos y no se cae por falta de memoria del sistema (0xC0000409). La cuenta pasa a una función propia con pruebas que fijan los números, y un comentario en la configuración explica el motivo. El producto no cambia: solo la configuración y los archivos de pruebas.

## What Changes

- Cap the test suite's workers by total and free memory
- Supuesto: main already caps the workers by free memory (commit 7eb1732, merged in #289), probably after job d9f534bb failed. The original failure may already be gone, so this change adds a total-memory cap and tests rather than fixing a failure seen on current main.
- Supuesto: Any memory cap computed at startup is only a snapshot. If other processes take memory during the run, it can still run out. The floor of 2 also means a machine that is truly out of memory can still fail.
- Supuesto: Importing a TS file from test/ in vitest.config.ts needs the '.js' suffix, which Vite resolves to the .ts file. If that fails, put the helper in a root file that the tsconfig covers, or keep the formula inline and test it by reading the source.
- Supuesto: On Windows, confirming that the whole suite finishes without memory errors depends on how much memory the machine has free at that moment. Verification can only check that npm test passes.

## Capabilities

### New Capabilities
- `test-suite-stability`: Cap the test suite's workers by total and free memory

### Modified Capabilities

## Impact

Generado por zero para el trabajo 3122aca8.
