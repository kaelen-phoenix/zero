import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { StationWait } from "../src/app.js";
import { waitFor } from "../src/wait.js";

/** A read that answers `value` on call number `at` (never without one), and a `sleep` that only takes note of its steps. */
function scripted(at?: number, value: unknown = "listo") {
  const steps: number[] = [];
  let reads = 0;
  return {
    steps,
    reads: () => reads,
    read: () => (++reads === at ? value : undefined),
    sleep: async (ms: number) => void steps.push(ms),
  };
}

describe("waitFor", () => {
  it("answers at once without sleeping", async () => {
    const s = scripted(1);
    expect(await waitFor(s.read, { timeoutMs: 1000, sleep: s.sleep })).toBe("listo");
    expect(s.reads()).toBe(1);
    expect(s.steps).toEqual([]);
  });

  it("takes any value other than undefined as the answer", async () => {
    for (const value of [false, null, 0, ""]) {
      const s = scripted(1, value);
      expect(await waitFor(s.read, { timeoutMs: 1000, sleep: s.sleep })).toBe(value);
      expect(s.steps).toEqual([]);
    }
  });

  it("answers after several reads", async () => {
    const s = scripted(3);
    expect(await waitFor(s.read, { timeoutMs: 1000, pollMs: 100, sleep: s.sleep })).toBe("listo");
    expect(s.reads()).toBe(3);
    expect(s.steps).toEqual([100, 100]);
  });

  it("reads once with a limit of 0", async () => {
    const s = scripted();
    expect(await waitFor(s.read, { timeoutMs: 0, sleep: s.sleep })).toBeUndefined();
    expect(s.reads()).toBe(1);
    expect(s.steps).toEqual([]);
  });

  it("reads once more after the last step and gives up", async () => {
    const s = scripted();
    expect(await waitFor(s.read, { timeoutMs: 300, pollMs: 100, sleep: s.sleep })).toBeUndefined();
    expect(s.reads()).toBe(4);
    expect(s.steps).toEqual([100, 100, 100]);
  });

  it("cuts the last step to the time left", async () => {
    const s = scripted();
    await waitFor(s.read, { timeoutMs: 250, pollMs: 100, sleep: s.sleep });
    expect(s.steps).toEqual([100, 100, 50]);
  });

  it("polls every second by default", async () => {
    const s = scripted();
    await waitFor(s.read, { timeoutMs: 2500, sleep: s.sleep });
    expect(s.steps).toEqual([1000, 1000, 500]);
  });

  it("sleeps on a real timer when none is injected", async () => {
    const s = scripted(2);
    expect(await waitFor(s.read, { timeoutMs: 1000, pollMs: 1 })).toBe("listo");
  });
});

describe("the on-demand waits of src/app.ts", () => {
  it("share the loop of src/wait.ts", () => {
    const code = readFileSync(new URL("../src/app.ts", import.meta.url), "utf8");
    expect(code).not.toContain("wait.timeoutMs - waited");
    expect(code).toMatch(/import \{[^}]*\bwaitFor\b[^}]*\} from "\.\/wait\.js"/);
    // One call each for the station, unjam, audit and update waits, and one for both research waits.
    expect(code.match(/await waitFor\(|return waitFor\(/g)).toHaveLength(5);
  });

  it("keep StationWait exported from src/app.ts", () => {
    const wait: StationWait = { timeoutMs: 0 };
    expect(wait.timeoutMs).toBe(0);
  });
});
