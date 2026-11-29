# Tasks

## 1. Implementación

- [ ] 1.1 Create test/workers.ts and export `testWorkers({ cpus, freeMem, totalMem }: { cpus: number; freeMem: number; totalMem: number }): number`. It returns Math.max(2, Math.min(Math.round(cpus * 1.5), Math.floor(freeMem / 2 ** 29), Math.floor(totalMem / (1.5 * 2 ** 30)))). Add a short English comment on why: each worker spawns git and node children and can take about 512 MB. Whole runs on a Windows machine with little memory died with 0xC0000409 / 'Zone Allocation failed' while the heap was only about 46 MB, so the OS ran out of memory, not the test. Free memory is a snapshot taken at startup, so total memory bounds it too.
- [ ] 1.2 Change vitest.config.ts to import testWorkers from './test/workers.js' and availableParallelism, freemem, totalmem from node:os. Set maxWorkers: testWorkers({ cpus: availableParallelism(), freeMem: freemem(), totalMem: totalmem() }). Keep testTimeout 120_000 and its comment, and replace the inline maxWorkers comment with a short pointer to the reason.
- [ ] 1.3 Add test/workers.test.ts with the four numeric scenarios (CPU limits, free memory limits, total memory limits, floor of 2), plus a check that the vitest.config.ts default export has testTimeout 120000 and an integer maxWorkers >= 2 that does not exceed the CPU and total-memory bounds.
- [ ] 1.4 Add an OpenSpec change under openspec/changes/ (proposal.md, tasks.md, specs/test-suite-stability/spec.md). Give its requirements new names, different from the ones in zero-579ed7a6 and zero-04cf10b6.
- [ ] 1.5 Add one line to docs/agents/core.md, where it describes tests or commands, saying that vitest's worker count is capped by CPUs, free memory and total memory (test/workers.ts).
- [ ] 1.6 Run `npm run typecheck`, `npx vitest run test/workers.test.ts`, `npx openspec validate --all` and `npm test`.
