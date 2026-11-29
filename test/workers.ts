const MiB = 2 ** 20;
const GiB = 2 ** 30;

/**
 * How many vitest workers a whole run may use. Most of the suite waits on git and node subprocesses, so more workers
 * than CPUs finish it sooner, but each worker with its git and node children can take about 512 MB. Whole runs on a
 * Windows machine with little memory died with 0xC0000409 / 'Zone Allocation failed' while the heap was only about
 * 46 MB: the OS ran out of memory, not the test. Free memory is a snapshot taken at startup, so total memory bounds it too.
 */
export function testWorkers({ cpus, freeMem, totalMem }: { cpus: number; freeMem: number; totalMem: number }): number {
  return Math.max(2, Math.min(Math.round(cpus * 1.5), Math.floor(freeMem / (512 * MiB)), Math.floor(totalMem / (1.5 * GiB))));
}
