# Spec Delta

## Purpose

La suite de pruebas va a calcular cuántos procesos en paralelo lanza según tres cosas: los núcleos de la máquina, la memoria libre y la memoria total. Toma el valor más bajo de los tres y nunca baja de 2. Así, en una máquina con poca memoria, `npm test` usa menos procesos y no se cae por falta de memoria del sistema (0xC0000409). La cuenta pasa a una función propia con pruebas que fijan los números, y un comentario en la configuración explica el motivo. El producto no cambia: solo la configuración y los archivos de pruebas.

## ADDED Requirements

### Requirement: La cantidad de workers respeta núcleos, memoria libre y memoria total
The test worker count MUST be the minimum of round(cpus * 1.5), floor(freeMem / 512 MiB) and floor(totalMem / 1.5 GiB), and never less than 2. It MUST be computed by a pure exported function (testWorkers in test/workers.ts) from those three inputs.

#### Scenario: La CPU limita
- **WHEN** testWorkers({ cpus: 4, freeMem: 64 GiB, totalMem: 64 GiB }) is called
- **THEN** it returns 6

#### Scenario: La memoria libre limita
- **WHEN** testWorkers({ cpus: 16, freeMem: 2 GiB, totalMem: 64 GiB }) is called
- **THEN** it returns 4

#### Scenario: La memoria total limita
- **WHEN** testWorkers({ cpus: 16, freeMem: 32 GiB, totalMem: 6 GiB }) is called
- **THEN** it returns 4

#### Scenario: Piso de 2
- **WHEN** testWorkers({ cpus: 1, freeMem: 100 MiB, totalMem: 1 GiB }) is called
- **THEN** it returns 2

### Requirement: La configuración de vitest usa la función
vitest.config.ts MUST set test.maxWorkers to testWorkers called with availableParallelism(), freemem() and totalmem() from node:os, and MUST keep testTimeout at 120000.

#### Scenario: Config conectada
- **WHEN** the default export of vitest.config.ts is imported in a test
- **THEN** test.maxWorkers equals testWorkers({ cpus: availableParallelism(), freeMem: freemem(), totalMem: totalmem() }) computed in the same process (or, if free memory moves between the two reads, it is an integer >= 2 and <= the CPU and total-memory bounds), and test.testTimeout is 120000
