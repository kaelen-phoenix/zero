# Spec Delta

## Purpose

`npm test` va a lanzar menos procesos en paralelo para que la máquina no se quede sin memoria. Ya no abre más procesos que núcleos tiene la máquina, cuenta 1 GB de memoria libre por proceso en lugar de 512 MB y sigue limitado por la memoria total. Nunca baja de 2. Además, si definís la variable de entorno ZERO_TEST_WORKERS con un número entero positivo (por ejemplo `ZERO_TEST_WORKERS=2`), la suite usa exactamente esa cantidad. Sirve para cuando la fábrica corre verify mientras otros trabajos están activos. El producto no cambia: solo cambian la configuración de pruebas, sus pruebas y la documentación.

## ADDED Requirements

### Requirement: Workers sin sobreasignación y con 1 GiB de memoria libre por worker
When no override is given, testWorkers MUST return max(2, min(cpus, floor(freeMem / 1 GiB), floor(totalMem / 1.5 GiB))): it SHALL NOT exceed the CPU count (except for the floor of 2) and SHALL count 1 GiB of free memory per worker.

#### Scenario: La CPU limita sin sobreasignar
- **WHEN** testWorkers({ cpus: 4, freeMem: 64 GiB, totalMem: 64 GiB }) is called
- **THEN** it returns 4

#### Scenario: La memoria libre limita a 1 GiB por worker
- **WHEN** testWorkers({ cpus: 16, freeMem: 3 GiB, totalMem: 64 GiB }) is called
- **THEN** it returns 3

#### Scenario: La memoria total limita
- **WHEN** testWorkers({ cpus: 16, freeMem: 32 GiB, totalMem: 6 GiB }) is called
- **THEN** it returns 4

#### Scenario: Piso de 2
- **WHEN** testWorkers({ cpus: 1, freeMem: 100 MiB, totalMem: 1 GiB }) is called
- **THEN** it returns 2

### Requirement: ZERO_TEST_WORKERS fija la cantidad de workers
When the override (the value of the ZERO_TEST_WORKERS environment variable) is a string made only of decimal digits whose value is a positive integer, testWorkers MUST return that integer as is, ignoring CPUs and memory. Any other value (undefined, empty, zero, negative, non-integer, or non-numeric) SHALL be ignored, and the computed limit SHALL be used instead.

#### Scenario: La variable fija la cantidad
- **WHEN** testWorkers({ cpus: 16, freeMem: 64 GiB, totalMem: 64 GiB, override: '3' }) is called
- **THEN** it returns 3

#### Scenario: La variable puede bajar del piso
- **WHEN** testWorkers({ cpus: 16, freeMem: 64 GiB, totalMem: 64 GiB, override: '1' }) is called
- **THEN** it returns 1

#### Scenario: Valores inválidos se ignoran
- **WHEN** testWorkers is called with cpus 4, freeMem 64 GiB, totalMem 64 GiB and override '', '0', '-2', '2.5' or 'abc'
- **THEN** it returns 4 in every case

### Requirement: La configuración de vitest pasa la variable de entorno
vitest.config.ts MUST set test.maxWorkers to testWorkers called with availableParallelism(), freemem(), totalmem() and process.env.ZERO_TEST_WORKERS, and MUST keep testTimeout at 120000.

#### Scenario: Config conectada sin variable
- **WHEN** the default export of vitest.config.ts is imported in a test while ZERO_TEST_WORKERS is not set
- **THEN** test.testTimeout is 120000, and test.maxWorkers is an integer >= 2 that is <= max(2, availableParallelism()) and <= max(2, floor(totalmem() / 1.5 GiB))

#### Scenario: Config conectada con variable
- **WHEN** the default export of vitest.config.ts is imported while ZERO_TEST_WORKERS holds a positive integer
- **THEN** test.maxWorkers equals that integer
