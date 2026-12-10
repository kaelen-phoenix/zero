import { availableParallelism, totalmem } from "node:os";
import { afterEach, describe, expect, it, vi } from "vitest";
import config from "../vitest.config.js";
import { cgroupCpuQuota, readCgroupCpuQuota, testWorkers } from "./workers.js";

const MiB = 2 ** 20;
const GiB = 2 ** 30;

describe("testWorkers", () => {
  it("is limited by the CPUs, without oversubscribing", () => {
    expect(testWorkers({ cpus: 4, freeMem: 64 * GiB, totalMem: 64 * GiB })).toBe(4);
  });

  it("is limited by the free memory, at 1 GiB per worker", () => {
    expect(testWorkers({ cpus: 16, freeMem: 3 * GiB, totalMem: 64 * GiB })).toBe(3);
  });

  it("is limited by the total memory", () => {
    expect(testWorkers({ cpus: 16, freeMem: 32 * GiB, totalMem: 6 * GiB })).toBe(4);
  });

  it("never goes below 2", () => {
    expect(testWorkers({ cpus: 1, freeMem: 100 * MiB, totalMem: 1 * GiB })).toBe(2);
  });

  it("takes the count from the override", () => {
    expect(testWorkers({ cpus: 16, freeMem: 64 * GiB, totalMem: 64 * GiB, override: "3" })).toBe(3);
  });

  it("lets the override go below the floor", () => {
    expect(testWorkers({ cpus: 16, freeMem: 64 * GiB, totalMem: 64 * GiB, override: "1" })).toBe(1);
  });

  it.each(["", "0", "-2", "2.5", "abc"])("ignores the invalid override %j", (override) => {
    expect(testWorkers({ cpus: 4, freeMem: 64 * GiB, totalMem: 64 * GiB, override })).toBe(4);
  });

  it("is limited by the cgroup CPU quota", () => {
    expect(testWorkers({ cpus: 16, cpuQuota: 2, freeMem: 64 * GiB, totalMem: 64 * GiB, memLimit: 4 * GiB })).toBe(2);
  });

  it("ignores a quota above the CPUs", () => {
    expect(testWorkers({ cpus: 4, cpuQuota: 8, freeMem: 64 * GiB, totalMem: 64 * GiB })).toBe(4);
  });

  it("is limited by the memory limit", () => {
    expect(testWorkers({ cpus: 16, freeMem: 64 * GiB, totalMem: 64 * GiB, memLimit: 6 * GiB, availableMem: 32 * GiB })).toBe(4);
  });

  it("is limited by the available memory", () => {
    expect(testWorkers({ cpus: 16, freeMem: 64 * GiB, totalMem: 64 * GiB, memLimit: 32 * GiB, availableMem: 3 * GiB })).toBe(3);
  });

  it("lets the override win over the quota", () => {
    expect(testWorkers({ cpus: 16, cpuQuota: 2, freeMem: 64 * GiB, totalMem: 64 * GiB, override: "5" })).toBe(5);
  });
});

describe("cgroupCpuQuota", () => {
  it("reads a limited quota", () => {
    expect(cgroupCpuQuota("200000 100000\n")).toBe(2);
  });

  it("is undefined when unlimited", () => {
    expect(cgroupCpuQuota("max 100000")).toBeUndefined();
  });

  it.each(["abc", "", "100 0"])("is undefined for garbage %j", (text) => {
    expect(cgroupCpuQuota(text)).toBeUndefined();
  });

  it("is undefined when the file is missing", () => {
    expect(readCgroupCpuQuota("/nonexistent/cpu.max")).toBeUndefined();
  });
});

describe("vitest.config.ts", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("uses testWorkers for maxWorkers and keeps the timeout", async () => {
    vi.stubEnv("ZERO_TEST_WORKERS", undefined);
    vi.resetModules();
    const test = (await import("../vitest.config.js")).default.test!;
    expect(test.testTimeout).toBe(120_000);
    const workers = test.maxWorkers;
    // Free memory can move between reads, so only the bounds are checked.
    expect(Number.isInteger(workers)).toBe(true);
    expect(workers).toBeGreaterThanOrEqual(2);
    expect(workers).toBeLessThanOrEqual(Math.max(2, availableParallelism()));
    expect(workers).toBeLessThanOrEqual(Math.max(2, Math.floor(totalmem() / (1.5 * GiB))));
    const quota = readCgroupCpuQuota();
    if (quota !== undefined) expect(workers).toBeLessThanOrEqual(Math.max(2, Math.floor(quota)));
  });

  it("takes maxWorkers from ZERO_TEST_WORKERS", async () => {
    vi.stubEnv("ZERO_TEST_WORKERS", "3");
    vi.resetModules();
    const test = (await import("../vitest.config.js")).default.test!;
    expect(test.maxWorkers).toBe(3);
    expect(test.testTimeout).toBe(120_000);
  });

  it("is the config vitest loads", () => {
    expect(config.test?.testTimeout).toBe(120_000);
  });
});
