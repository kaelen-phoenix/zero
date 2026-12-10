import { readFileSync } from "node:fs";

const GiB = 2 ** 30;

/**
 * How many vitest workers a whole run may use. Never more than the CPUs: each worker's git and node children compete
 * with the daemon and the other jobs' runs for the same memory. Each worker with its children can take about 1 GiB.
 * Whole runs on a Windows machine died with 0xC0000409 / 'Zone Allocation failed' while the heap was only about 45 MB:
 * the OS ran out of memory, not the test. Free memory is only a snapshot taken at startup, so total memory bounds it too.
 * Inside a container os reports the host's values, so the cgroup CPU quota (`cpuQuota`), the constrained memory
 * (`memLimit`) and the available memory (`availableMem`) bound it as well, when given.
 * ZERO_TEST_WORKERS (`override`), a positive integer, fixes the count, for when the line runs verify alongside other jobs.
 */
export function testWorkers({
  cpus,
  freeMem,
  totalMem,
  cpuQuota,
  memLimit,
  availableMem,
  override,
}: {
  cpus: number;
  freeMem: number;
  totalMem: number;
  cpuQuota?: number;
  memLimit?: number;
  availableMem?: number;
  override?: string;
}): number {
  if (override !== undefined && /^\d+$/.test(override) && Number(override) > 0) return Number(override);
  const bounds = [cpus, Math.floor(freeMem / GiB), Math.floor(totalMem / (1.5 * GiB))];
  if (cpuQuota !== undefined) bounds.push(Math.floor(cpuQuota));
  if (memLimit !== undefined) bounds.push(Math.floor(memLimit / (1.5 * GiB)));
  if (availableMem !== undefined) bounds.push(Math.floor(availableMem / GiB));
  return Math.max(2, Math.min(...bounds));
}

/** CPUs allowed by the text of the cgroup v2 cpu.max ("<quota> <period>"), or undefined when unlimited or malformed. */
export function cgroupCpuQuota(text: string): number | undefined {
  const [quota, period] = text.trim().split(/\s+/);
  if (!/^\d+$/.test(quota ?? "") || !/^\d+$/.test(period ?? "")) return undefined;
  const cpus = Number(quota) / Number(period);
  return Number.isFinite(cpus) && cpus > 0 ? cpus : undefined;
}

/** The cgroup CPU quota of this process, or undefined when there is none or it cannot be read. */
export function readCgroupCpuQuota(path = "/sys/fs/cgroup/cpu.max"): number | undefined {
  try {
    return cgroupCpuQuota(readFileSync(path, "utf8"));
  } catch {
    return undefined;
  }
}
