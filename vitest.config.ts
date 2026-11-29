import { availableParallelism, freemem } from "node:os";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Line and daemon tests drive real git repositories end to end; on Windows under parallel load they can exceed the 5 s default;
    // the conflict tests take 17–31 s alone and went past 60 s in a whole run.
    testTimeout: 120_000,
    // Most of the suite waits on git and node subprocesses, so more workers than CPUs finish it sooner than vitest's default (CPUs - 1).
    // Each worker with its git and node children can take about 512 MB; whole runs on a loaded machine died out of memory
    // (exit 0xC0000409), so the free memory caps the count too.
    maxWorkers: Math.max(2, Math.min(Math.round(availableParallelism() * 1.5), Math.floor(freemem() / 2 ** 29))),
  },
});
