# Tasks

## 1. Implementación

- [ ] 1.1 In test/workers.ts add optional cpuQuota, memLimit and availableMem params to testWorkers, folded into the min() with the same per-worker ratios; keep override and floor of 2 first/last as today.
- [ ] 1.2 In test/workers.ts export cgroupCpuQuota(text?: string) parsing cpu.max, and a small reader that returns undefined on any read error (non-Linux, cgroup v1).
- [ ] 1.3 In vitest.config.ts read /sys/fs/cgroup/cpu.max safely and pass cpuQuota, process.constrainedMemory() and process.availableMemory?.() (treating 0/undefined as absent).
- [ ] 1.4 Add cases to test/workers.test.ts for the scenarios above, keeping existing ones passing.
- [ ] 1.5 Update the test-workers paragraph in docs/agents/core.md; run npm run typecheck and npm test.
