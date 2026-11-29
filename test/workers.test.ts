import { availableParallelism, freemem, totalmem } from "node:os";
import { describe, expect, it } from "vitest";
import config from "../vitest.config.js";
import { testWorkers } from "./workers.js";

const MiB = 2 ** 20;
const GiB = 2 ** 30;

describe("testWorkers", () => {
  it("is limited by the CPUs", () => {
    expect(testWorkers({ cpus: 4, freeMem: 64 * GiB, totalMem: 64 * GiB })).toBe(6);
  });

  it("is limited by the free memory", () => {
    expect(testWorkers({ cpus: 16, freeMem: 2 * GiB, totalMem: 64 * GiB })).toBe(4);
  });

  it("is limited by the total memory", () => {
    expect(testWorkers({ cpus: 16, freeMem: 32 * GiB, totalMem: 6 * GiB })).toBe(4);
  });

  it("never goes below 2", () => {
    expect(testWorkers({ cpus: 1, freeMem: 100 * MiB, totalMem: 1 * GiB })).toBe(2);
  });
});

describe("vitest.config.ts", () => {
  it("uses testWorkers for maxWorkers and keeps the timeout", () => {
    const test = config.test!;
    expect(test.testTimeout).toBe(120_000);
    const cpus = availableParallelism();
    const expected = testWorkers({ cpus, freeMem: freemem(), totalMem: totalmem() });
    const workers = test.maxWorkers;
    if (workers === expected) return;
    // Free memory can move between the config's read and this one.
    expect(Number.isInteger(workers)).toBe(true);
    expect(workers).toBeGreaterThanOrEqual(2);
    expect(workers).toBeLessThanOrEqual(Math.max(2, Math.round(cpus * 1.5)));
    expect(workers).toBeLessThanOrEqual(Math.max(2, Math.floor(totalmem() / (1.5 * GiB))));
  });
});
