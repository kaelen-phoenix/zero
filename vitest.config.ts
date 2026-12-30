import { availableParallelism, freemem, totalmem } from "node:os";
import { configDefaults, defineConfig } from "vitest/config";
import { withoutProxyWarning } from "./src/box/run.js";
import FailedNames from "./test/failed-names.js";
import { readCgroupCpuQuota, testWorkers } from "./test/workers.js";

export default defineConfig({
  test: {
    // A sandbox left by a killed Stryker run holds copies of the tests. Relative to the root, so that they are still found when Vitest runs inside one.
    exclude: [...configDefaults.exclude, ".stryker-tmp/**"],
    // Fake engines the tests launch must not depend on the box's NODE_USE_ENV_PROXY=1, which makes Node warn on stderr.
    env: { NODE_OPTIONS: withoutProxyWarning(process.env.NODE_OPTIONS) },
    // Line and daemon tests drive real git repositories end to end; on Windows under parallel load they can exceed the 5 s default;
    // the conflict tests take 17–31 s alone and went past 60 s in a whole run.
    testTimeout: 120_000,
    // zero's verify keeps only the tail of the output, and the logs of passing tests pushed the names of failed tests out of it.
    silent: "passed-only",
    // The failures go to stderr and may land before that tail: their names are repeated at the end of stdout.
    reporters: [...configDefaults.reporters, new FailedNames()],
    // Capped by CPUs, free memory and total memory, or fixed by ZERO_TEST_WORKERS: see test/workers.ts for why.
    maxWorkers: testWorkers({
      cpus: availableParallelism(),
      freeMem: freemem(),
      totalMem: totalmem(),
      cpuQuota: readCgroupCpuQuota(),
      memLimit: positive(process.constrainedMemory?.()),
      availableMem: positive(process.availableMemory?.()),
      override: process.env.ZERO_TEST_WORKERS,
    }),
  },
});

function positive(n: number | undefined): number | undefined {
  return n !== undefined && Number.isFinite(n) && n > 0 ? n : undefined;
}
