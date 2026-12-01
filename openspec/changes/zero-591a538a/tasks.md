# Tasks

## 1. Implementación

- [ ] 1.1 In test/workers.ts, change testWorkers to take { cpus, freeMem, totalMem, override?: string }. If override matches /^\d+$/ and its value is > 0, return Number(override). Otherwise return Math.max(2, Math.min(cpus, Math.floor(freeMem / GiB), Math.floor(totalMem / (1.5 * GiB)))). Rewrite the doc comment: no oversubscription, because each worker's git and node children compete with the daemon and other jobs; 1 GiB per worker; free memory is only a startup snapshot; ZERO_TEST_WORKERS fixes the count when the line runs verify alongside other jobs. Drop the MiB constant if it is no longer used.
- [ ] 1.2 In vitest.config.ts, pass override: process.env.ZERO_TEST_WORKERS to testWorkers and update the short maxWorkers comment so it mentions ZERO_TEST_WORKERS. Keep testTimeout 120_000 and its comment.
- [ ] 1.3 Update test/workers.test.ts to the scenarios: CPU limits (4 CPUs → 4), free memory limits (16 CPUs, 3 GiB free → 3), total memory limits (6 GiB → 4), floor of 2, override '3' → 3, override '1' → 1, and invalid overrides ('', '0', '-2', '2.5', 'abc') ignored. Update the vitest.config.ts check: when ZERO_TEST_WORKERS is a positive integer, maxWorkers equals it. Otherwise it is an integer >= 2 and <= max(2, cpus) and <= max(2, floor(totalmem/1.5 GiB)), and testTimeout is 120000.
- [ ] 1.4 Update the vitest.config.ts line in docs/agents/core.md to describe the new formula (one per CPU, one per GiB of free memory, one per 1.5 GiB of total memory, never less than 2) and the ZERO_TEST_WORKERS override. If README.md or README.es.md mention test workers, update both the same way (today they do not).
- [ ] 1.5 Run npm run typecheck and npm test.
