# Spec Delta

## Purpose

Cuando las pruebas corren dentro de la caja (2 CPUs y 4 GB), vitest va a calcular cuántos procesos paralelos usar con los límites reales de la caja y no con los del equipo anfitrión. Así la corrida de `npm test` no satura CPU ni memoria y deja de pasarse de los 120 minutos. Fuera de un contenedor el resultado no cambia, y ZERO_TEST_WORKERS sigue mandando si está definido.

## ADDED Requirements

### Requirement: CPU quota bounds workers
testWorkers MUST NOT return more workers than the cgroup CPU quota (floored) when a quota is given, subject to the existing floor of 2.

#### Scenario: 16 visible CPUs, quota 2, 4 GiB limit
- **WHEN** testWorkers is called with cpus 16, cpuQuota 2, freeMem 64 GiB, totalMem 64 GiB, memLimit 4 GiB
- **THEN** it returns 2

#### Scenario: quota above CPUs
- **WHEN** cpuQuota is 8 and cpus is 4 with ample memory
- **THEN** it returns 4

### Requirement: Memory limit bounds workers
testWorkers SHALL treat a constrained memory limit and the available memory as additional bounds, at 1 GiB free and 1.5 GiB total per worker, like freeMem and totalMem.

#### Scenario: memory limit 6 GiB
- **WHEN** memLimit is 6 GiB, availableMem 32 GiB, cpus 16 and no quota
- **THEN** it returns 4

#### Scenario: available memory 3 GiB
- **WHEN** availableMem is 3 GiB with a larger limit
- **THEN** it returns 3

### Requirement: Unchanged outside a container
testWorkers MUST return the same result as before when cpuQuota, memLimit and availableMem are all absent.

#### Scenario: existing cases
- **WHEN** the existing test cases are run without the new fields
- **THEN** they pass unchanged, including the floor of 2

### Requirement: Override wins
ZERO_TEST_WORKERS, when a valid positive integer, SHALL fix the count regardless of cgroup limits.

#### Scenario: override with quota
- **WHEN** override is '5' and cpuQuota is 2
- **THEN** it returns 5

### Requirement: cgroup cpu.max parsing
A cgroupCpuQuota function MUST parse the text of /sys/fs/cgroup/cpu.max into a CPU count, and return undefined when the quota is 'max', the text is malformed, or the file cannot be read.

#### Scenario: limited
- **WHEN** the content is '200000 100000'
- **THEN** it returns 2

#### Scenario: unlimited
- **WHEN** the content is 'max 100000'
- **THEN** it returns undefined

#### Scenario: missing or garbage
- **WHEN** the file is absent or content is 'abc'
- **THEN** it returns undefined without throwing

### Requirement: Config passes the limits
vitest.config.ts SHALL pass the cgroup CPU quota, process.constrainedMemory() and process.availableMemory() to testWorkers, ignoring values that are 0 or unavailable.

#### Scenario: config bounds
- **WHEN** the config is loaded without ZERO_TEST_WORKERS
- **THEN** maxWorkers is an integer >= 2 and no greater than max(2, floor(quota)) when a quota is readable
