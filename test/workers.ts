const GiB = 2 ** 30;

/**
 * How many vitest workers a whole run may use. Never more than the CPUs: each worker's git and node children compete
 * with the daemon and the other jobs' runs for the same memory. Each worker with its children can take about 1 GiB.
 * Whole runs on a Windows machine died with 0xC0000409 / 'Zone Allocation failed' while the heap was only about 45 MB:
 * the OS ran out of memory, not the test. Free memory is only a snapshot taken at startup, so total memory bounds it too.
 * ZERO_TEST_WORKERS (`override`), a positive integer, fixes the count, for when the line runs verify alongside other jobs.
 */
export function testWorkers({ cpus, freeMem, totalMem, override }: { cpus: number; freeMem: number; totalMem: number; override?: string }): number {
  if (override !== undefined && /^\d+$/.test(override) && Number(override) > 0) return Number(override);
  return Math.max(2, Math.min(cpus, Math.floor(freeMem / GiB), Math.floor(totalMem / (1.5 * GiB))));
}
